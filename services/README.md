# EGTTS Service Setup

This service provides Egyptian Arabic text-to-speech using the [EGTTS-V0.1 model](https://huggingface.co/OmarSamir/EGTTS-V0.1).

## Prerequisites

1. **Python 3.8+** with pip
2. **CUDA-capable GPU** (recommended) or CPU (slower)
3. **Model files** from Hugging Face

## Installation

1. Install Python dependencies:
```bash
cd services
pip3 install -r requirements.txt
```

2. Download the EGTTS-V0.1 model:
```bash
# Option 1: Using git-lfs (recommended)
git lfs install
git clone https://huggingface.co/OmarSamir/EGTTS-V0.1 ./models/EGTTS-V0.1

# Option 2: Download manually from https://huggingface.co/OmarSamir/EGTTS-V0.1
# and extract to ./models/EGTTS-V0.1/
```

3. (Optional) Download or create a speaker audio file:
   - Place a WAV file of an Egyptian Arabic speaker at `./models/speaker.wav`
   - This improves voice quality and consistency
   - If not provided, the model will use default embeddings

## Configuration

Set environment variables (optional):

```bash
export EGTTS_MODEL_DIR="./models/EGTTS-V0.1"  # Path to model directory
export EGTTS_SPEAKER_AUDIO="./models/speaker.wav"  # Path to speaker audio
export TTS_PORT=8001  # Port for the service (default: 8001)
export USE_DEEPSPEED="true"  # Use DeepSpeed for faster inference (requires GPU)
```

## Running the Service

```bash
cd services
python tts_service.py
```

The service will start on `http://localhost:8001` (or the port specified in `TTS_PORT`).

## API Endpoints

### Health Check
```
GET /health
```

Returns:
```json
{
  "status": "ok",
  "model_loaded": true,
  "device": "cuda"
}
```

### Text-to-Speech
```
POST /tts
Content-Type: application/json

{
  "text": "صباح الخير",
  "lang": "ar"
}
```

Returns: WAV audio file

## Troubleshooting

1. **Model not loading**: Ensure the model directory contains `config.json` and checkpoint files
2. **CUDA errors**: If you don't have a GPU, the model will run on CPU (slower)
3. **Import errors**: Make sure all dependencies are installed: `pip install -r requirements.txt`
4. **Out of memory**: Reduce batch size or use CPU mode

## Notes

- First request may be slow as the model initializes
- GPU is recommended for faster inference
- The service will fall back to CPU if CUDA is not available

