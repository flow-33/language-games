"""
Egyptian Arabic Text-to-Speech Service using EGTTS-V0.1
This service provides an HTTP API for generating Egyptian Arabic speech.
"""

import os
import sys
import re
import json
import wave
import hashlib
import numpy as np
import torch
import torchaudio
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import io
import logging
import psutil
import threading

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="EGTTS Service")

# CORS & Private Network Access middleware so localhost and optional hosted HTTPS origins can call local EGTTS
_raw_origins = os.getenv("TTS_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
_allowed_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=("*" not in _allowed_origins),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_private_network_header(request, call_next):
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

# Global model variable
model = None
gpt_cond_latent = None
speaker_embedding = None
inference_lock = threading.Lock()

# Loading state tracking
loading_state = {
    "status": "idle",  # idle, loading, loaded, error
    "stage": None,  # config, model_init, checkpoint, embeddings, complete
    "progress": 0,  # 0-100
    "message": "",
    "error": None,
    "memory_mb": 0,
}

class TTSRequest(BaseModel):
    text: str
    lang: str = "ar"

def update_memory():
    """Update memory usage in loading state."""
    try:
        process = psutil.Process(os.getpid())
        loading_state["memory_mb"] = int(process.memory_info().rss / 1024 / 1024)
    except:
        pass

def load_model():
    """Load the EGTTS model and compute speaker embeddings."""
    global model, gpt_cond_latent, speaker_embedding, loading_state
    
    if model is not None:
        logger.info("Model already loaded")
        loading_state["status"] = "loaded"
        loading_state["progress"] = 100
        return
    
    loading_state["status"] = "loading"
    loading_state["progress"] = 0
    loading_state["error"] = None
    
    try:
        from TTS.tts.configs.xtts_config import XttsConfig
        from TTS.tts.models.xtts import Xtts
        
        logger.info("Loading EGTTS model...")
        loading_state["stage"] = "config"
        loading_state["message"] = "Loading configuration..."
        loading_state["progress"] = 5
        update_memory()
        
        # Model paths - adjust these based on where you download the model
        # You'll need to download the model from Hugging Face first
        MODEL_DIR = os.getenv("EGTTS_MODEL_DIR", "./models/EGTTS-V0.1")
        SPEAKER_AUDIO = os.getenv("EGTTS_SPEAKER_AUDIO", "./models/speaker.wav")
        
        if not os.path.exists(MODEL_DIR):
            error_msg = f"Model directory not found: {MODEL_DIR}"
            logger.error(error_msg)
            logger.error("Please download the model from https://huggingface.co/OmarSamir/EGTTS-V0.1")
            loading_state["status"] = "error"
            loading_state["error"] = error_msg
            raise FileNotFoundError(error_msg)
        
        if not os.path.exists(SPEAKER_AUDIO):
            logger.warning(f"Speaker audio not found: {SPEAKER_AUDIO}")
            logger.warning("Using default speaker embedding. For best results, provide a speaker audio file.")
        
        # Load config
        config_path = os.path.join(MODEL_DIR, "config.json")
        if not os.path.exists(config_path):
            error_msg = f"Config file not found: {config_path}"
            loading_state["status"] = "error"
            loading_state["error"] = error_msg
            raise FileNotFoundError(error_msg)
        
        config = XttsConfig()
        config.load_json(config_path)
        loading_state["progress"] = 10
        update_memory()
        
        # Initialize model in a local variable so /status never reports model_loaded=True prematurely
        loading_state["stage"] = "model_init"
        loading_state["message"] = "Initializing model architecture..."
        logger.info("Initializing model...")
        loaded_model = Xtts.init_from_config(config)
        loading_state["progress"] = 20
        update_memory()
        
        # Load checkpoint
        loading_state["stage"] = "checkpoint"
        loading_state["message"] = "Loading model weights (this may take 1-2 minutes)..."
        logger.info("Loading checkpoint...")
        vocab_path = os.path.join(MODEL_DIR, "vocab.json")
        if not os.path.exists(vocab_path):
            vocab_path = None
        
        use_deepspeed = os.getenv("USE_DEEPSPEED", "false").lower() == "true"
        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info(f"Using device: {device}")
        
        loaded_model.load_checkpoint(
            config,
            checkpoint_dir=MODEL_DIR,
            use_deepspeed=use_deepspeed,
            vocab_path=vocab_path if vocab_path else None
        )
        loading_state["progress"] = 70
        update_memory()
        
        if device == "cuda":
            loaded_model.cuda()
        else:
            loaded_model.cpu()
        loading_state["progress"] = 80
        update_memory()
        
        # Compute speaker embeddings
        loading_state["stage"] = "embeddings"
        loading_state["message"] = "Computing speaker embeddings..."
        if os.path.exists(SPEAKER_AUDIO):
            logger.info("Computing speaker latents from audio file...")
            cond_latent, spk_emb = loaded_model.get_conditioning_latents(
                audio_path=[SPEAKER_AUDIO]
            )
        else:
            speaker_ref = os.path.join(MODEL_DIR, "speaker_reference.wav")
            if os.path.exists(speaker_ref):
                logger.info("Using speaker_reference.wav from model directory...")
                cond_latent, spk_emb = loaded_model.get_conditioning_latents(
                    audio_path=[speaker_ref]
                )
            else:
                logger.warning("No speaker reference audio found.")
                cond_latent = None
                spk_emb = None
        
        gpt_cond_latent = cond_latent
        speaker_embedding = spk_emb
        model = loaded_model
        loading_state["stage"] = "complete"
        loading_state["status"] = "loaded"
        loading_state["progress"] = 100
        loading_state["message"] = "Model loaded successfully!"
        update_memory()
        logger.info("Model loaded successfully!")
        
    except ImportError as e:
        error_msg = f"Missing dependencies: {e}"
        logger.error(error_msg)
        logger.error("Please install: pip install git+https://github.com/coqui-ai/TTS transformers deepspeed")
        loading_state["status"] = "error"
        loading_state["error"] = error_msg
        raise
    except Exception as e:
        error_msg = str(e)
        logger.error(f"Error loading model: {e}")
        loading_state["status"] = "error"
        loading_state["error"] = error_msg
        raise

@app.on_event("startup")
async def startup_event():
    """Load model on startup in background thread."""
    def load_in_background():
        try:
            load_model()
        except Exception as e:
            logger.error(f"Failed to load model on startup: {e}")
            logger.error("Service will start but TTS requests will fail until model is loaded.")
    
    # Load in background thread so the API can respond immediately
    thread = threading.Thread(target=load_in_background, daemon=True)
    thread.start()

@app.get("/health")
async def health():
    """Health check endpoint."""
    update_memory()
    ready = model is not None and loading_state["status"] == "loaded"
    return {
        "status": "ok",
        "model_loaded": ready,
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "loading": loading_state
    }

@app.get("/status")
async def status():
    """Detailed status endpoint with loading progress."""
    update_memory()
    ready = model is not None and loading_state["status"] == "loaded"
    return {
        "model_loaded": ready,
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "loading": loading_state
    }

@app.post("/reload")
async def reload_model():
    """Reload the model."""
    global model, gpt_cond_latent, speaker_embedding, loading_state
    
    # Reset model state
    model = None
    gpt_cond_latent = None
    speaker_embedding = None
    loading_state = {
        "status": "idle",
        "stage": None,
        "progress": 0,
        "message": "",
        "error": None,
        "memory_mb": 0,
    }
    
    # Load in background
    def load_in_background():
        try:
            load_model()
        except Exception as e:
            logger.error(f"Failed to reload model: {e}")
    
    thread = threading.Thread(target=load_in_background, daemon=True)
    thread.start()
    
    return {"status": "reloading", "message": "Model reload started"}

_AR_LETTER_RE = re.compile(r"[\u0621-\u064A]")


def prepare_text_for_tts(raw_text: str):
    """
    Normalize flashcard formatting and ensure terminal punctuation so XTTS
    receives a clean EOS signal instead of trailing into extra hallucinated words.
    Returns (cleaned_text, ar_letter_count, word_count, has_internal_pause).
    """
    t = (raw_text or "").strip()
    t = t.replace("\u0640", "")  # strip tatweel
    t = t.replace("...", " ").replace("…", " ")
    t = t.replace("(", " ").replace(")", " ")
    # Replace flashcard alternative separators (/ \ -) with an Arabic comma pause
    t = re.sub(r"\s*[/\\\-–—]+\s*", "، ", t)
    t = re.sub(r"\s+", " ", t).strip()
    t = t.strip("،, ")
    t = re.sub(r"\s+", " ", t).strip()

    if not t:
        return "", 0, 0, False

    if t[-1] not in ".!؟?":
        t = t + "."

    ar_letter_count = len(_AR_LETTER_RE.findall(t))
    word_count = len([w for w in t.split() if w])
    has_internal_pause = any(ch in t for ch in ("،", ",", ";", "؛"))
    return t, ar_letter_count, word_count, has_internal_pause


def trim_and_clean_wav(
    wav_np: np.ndarray,
    sample_rate: int,
    word_count: int,
    has_internal_pause: bool,
) -> tuple:
    """
    Trim leading/trailing silence and truncate any post-pause trailing hallucination
    on short (<=3 word, single-clause) flashcards.
    Returns (cleaned_wav, trimmed_hallucination_flag).
    """
    w = np.asarray(wav_np, dtype=np.float32).squeeze()
    if w.ndim != 1 or len(w) == 0:
        return w, False

    frame_len = max(1, int(sample_rate * 0.02))  # 20ms frames
    num_frames = len(w) // frame_len
    if num_frames == 0:
        return w, False

    rms = np.sqrt(np.mean(w[: num_frames * frame_len].reshape(num_frames, frame_len) ** 2, axis=1))
    peak_rms = float(np.max(rms)) if len(rms) else 0.0
    if peak_rms < 1e-5:
        return w, False

    active = rms > (peak_rms * 0.04)
    active_idx = np.where(active)[0]
    if len(active_idx) == 0:
        return w, False

    start_frame = int(active_idx[0])
    end_frame = int(active_idx[-1])
    truncated_tail = False

    # Short single-clause flashcards: if speech stops cleanly for >= 0.35s and restarts,
    # the second island is almost always XTTS babble.
    if word_count <= 3 and not has_internal_pause:
        gap_frames = 18  # 360ms of silence
        min_speech_frames = 8  # 160ms of initial speech
        saw_speech = 0
        sil_run = 0
        last_speech_before_gap = start_frame
        for f in range(start_frame, end_frame + 1):
            if active[f]:
                if saw_speech >= min_speech_frames and sil_run >= gap_frames:
                    end_frame = last_speech_before_gap
                    truncated_tail = True
                    break
                saw_speech += 1
                sil_run = 0
                last_speech_before_gap = f
            else:
                if saw_speech >= min_speech_frames:
                    sil_run += 1

    lead_samples = int(sample_rate * 0.025)
    tail_samples = int(sample_rate * 0.07)
    s_idx = max(0, start_frame * frame_len - lead_samples)
    e_idx = min(len(w), (end_frame + 1) * frame_len + tail_samples)
    cleaned = w[s_idx:e_idx].copy()

    # 10ms fade-out to prevent click/pop
    fade_len = min(len(cleaned), int(sample_rate * 0.01))
    if fade_len > 1:
        cleaned[-fade_len:] *= np.linspace(1.0, 0.0, fade_len, dtype=np.float32)

    return cleaned, truncated_tail


@app.post("/tts")
async def text_to_speech(request: TTSRequest):
    """Generate speech from text."""
    if model is None or gpt_cond_latent is None or speaker_embedding is None:
        raise HTTPException(
            status_code=503,
            detail="TTS model still loading. Please try again in a moment."
        )
    
    if not request.text or not request.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    
    if request.lang != "ar":
        raise HTTPException(
            status_code=400,
            detail="This service only supports Arabic (ar). Use browser TTS for other languages."
        )
    
    try:
        prepared_text, ar_letters, word_count, has_pause = prepare_text_for_tts(request.text)
        if not prepared_text:
            raise HTTPException(status_code=400, detail="Text cannot be empty after cleanup")

        logger.info(f"Generating speech for: {request.text[:40]!r} -> {prepared_text[:50]!r}")
        
        # Serialize CUDA inference and dynamically cap max_gen_mel_tokens to prevent runaway babble
        with inference_lock:
            orig_max_tokens = getattr(model.gpt, "max_gen_mel_tokens", 605)
            # ~21.5 mel tokens/sec; generous cap scales with Arabic letter count
            dynamic_cap = min(orig_max_tokens, max(55, int((1.6 + ar_letters * 0.20) * 22)))
            try:
                model.gpt.max_gen_mel_tokens = dynamic_cap
                out = model.inference(
                    prepared_text,
                    "ar",
                    gpt_cond_latent,
                    speaker_embedding,
                    temperature=0.2,
                    top_p=0.7,
                    top_k=20,
                    repetition_penalty=5.0,
                    do_sample=True,
                )
                sample_rate = int(out.get("sample_rate") or 24000)
                best_wav, trimmed_flag = trim_and_clean_wav(
                    out["wav"], sample_rate, word_count, has_pause
                )
                best_sec = len(best_wav) / sample_rate

                max_expected_sec = max(1.8, 0.9 + ar_letters * 0.16) + (0.5 if has_pause else 0.0)
                retried = False
                if best_sec > max_expected_sec:
                    retried = True
                    out2 = model.inference(
                        prepared_text,
                        "ar",
                        gpt_cond_latent,
                        speaker_embedding,
                        temperature=0.15,
                        top_p=0.6,
                        top_k=10,
                        repetition_penalty=6.0,
                        do_sample=True,
                    )
                    sr2 = int(out2.get("sample_rate") or 24000)
                    wav2, trimmed2 = trim_and_clean_wav(
                        out2["wav"], sr2, word_count, has_pause
                    )
                    sec2 = len(wav2) / sr2
                    if 0.25 <= sec2 < best_sec:
                        best_wav = wav2
                        sample_rate = sr2
                        best_sec = sec2
                        trimmed_flag = trimmed2
            finally:
                model.gpt.max_gen_mel_tokens = orig_max_tokens
        
        # Encode PCM-16 WAV using stdlib wave (avoids torchaudio backend issues on Windows)
        wav_np = np.clip(best_wav, -1.0, 1.0)
        pcm16 = (wav_np * 32767.0).astype(np.int16)
        
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(pcm16.tobytes())
        buffer.seek(0)
        
        text_hash = hashlib.md5(request.text.encode("utf-8")).hexdigest()[:12]
        logger.info(
            f"Speech generated: dur={best_sec:.2f}s cap={dynamic_cap} retried={retried} trimmed={trimmed_flag}"
        )
        
        return StreamingResponse(
            buffer,
            media_type="audio/wav",
            headers={
                "Content-Disposition": f'attachment; filename="tts_{text_hash}.wav"'
            }
        )
        
    except Exception as e:
        logger.error(f"Error generating speech: {e}")
        raise HTTPException(status_code=500, detail=f"Error generating speech: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("TTS_PORT", "8001"))
    uvicorn.run(app, host="0.0.0.0", port=port)

