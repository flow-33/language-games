# EGTTS Integration Setup Guide

This guide explains how to set up the Egyptian Arabic Text-to-Speech (EGTTS) service using the [EGTTS-V0.1 model](https://huggingface.co/OmarSamir/EGTTS-V0.1).

## Overview

The pronunciation system now uses:
- **EGTTS-V0.1** for Egyptian Arabic (when service is running)
- **Browser TTS** as fallback for Arabic and for all other languages

## Quick Start

### Option 1: Using the Startup Script (Recommended)

```bash
cd services
./start_tts.sh
```

This script will:
- Create a Python virtual environment if needed
- Install all dependencies
- Check for the model
- Start the service on port 8001

### Option 2: Manual Setup

1. **Install Python dependencies:**
```bash
cd services
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip3 install -r requirements.txt  # Use pip3 on macOS, or pip if pip3 isn't available
```

2. **Download the EGTTS model:**
```bash
# Install git-lfs if you haven't already
git lfs install

# Clone the model (this may take a while - it's several GB)
cd services
mkdir -p models
git clone https://huggingface.co/OmarSamir/EGTTS-V0.1 ./models/EGTTS-V0.1
```

3. **Start the service:**
```bash
cd services
source venv/bin/activate
python3 tts_service.py
```

The service will start on `http://localhost:8001`.

## Configuration

You can customize the service using environment variables:

```bash
export EGTTS_MODEL_DIR="./models/EGTTS-V0.1"  # Path to model
export EGTTS_SPEAKER_AUDIO="./models/speaker.wav"  # Optional speaker audio
export TTS_PORT=8001  # Service port
export USE_DEEPSPEED="true"  # Use DeepSpeed (requires GPU)
```

Or set them in your Next.js `.env.local`:
```env
TTS_SERVICE_URL=http://localhost:8001
```

## How It Works

1. When you click the pronunciation button for Arabic text:
   - The app first tries to call `/api/pronounce` (which proxies to the Python service)
   - If the service is unavailable, it automatically falls back to browser TTS
   - Other languages always use browser TTS

2. The Python service:
   - Loads the EGTTS model on startup
   - Generates high-quality Egyptian Arabic speech
   - Returns WAV audio files

## Troubleshooting

### Service won't start

**Error: "Model directory not found"**
- Make sure you've downloaded the model to `./models/EGTTS-V0.1`
- Check that the directory contains `config.json`

**Error: "Missing dependencies"**
- Run: `pip3 install -r requirements.txt` (or `pip install -r requirements.txt` if pip3 isn't available)
- Make sure you're in the virtual environment

**Error: CUDA/GPU issues**
- The service will automatically fall back to CPU if CUDA is unavailable
- CPU mode is slower but will work

### Service starts but requests fail

**Check service health:**
```bash
curl http://localhost:8001/health
```

**Check Next.js API:**
```bash
curl http://localhost:3000/api/pronounce -X GET
```

### Audio quality issues

- Try providing a speaker audio file at `./models/speaker.wav`
- This improves voice consistency and quality
- Use a clean WAV file of an Egyptian Arabic speaker

## Performance Notes

- **First request**: May be slow (5-10 seconds) as the model initializes
- **Subsequent requests**: Much faster (1-2 seconds)
- **GPU recommended**: For best performance, use a CUDA-capable GPU
- **CPU mode**: Works but is slower (5-10 seconds per request)

## Development

To run the service in development mode with auto-reload:

```bash
cd services
source venv/bin/activate
uvicorn tts_service:app --reload --port 8001
```

## Production Deployment

For production, consider:
1. Using a process manager (PM2, systemd, etc.)
2. Running the service on a separate server
3. Using a reverse proxy (nginx) for load balancing
4. Caching frequently requested audio files

## Fallback Behavior

If the EGTTS service is unavailable:
- Arabic pronunciation will use browser TTS (may not be Egyptian accent)
- All other languages continue using browser TTS
- No errors are shown to the user - it just works

## Model Information

- **Model**: [EGTTS-V0.1](https://huggingface.co/OmarSamir/EGTTS-V0.1)
- **Architecture**: XTTS v2
- **Language**: Egyptian Arabic
- **License**: coqui-public-model-license
- **Size**: Several GB (requires git-lfs)

## Support

If you encounter issues:
1. Check the service logs in the terminal
2. Verify the model is downloaded correctly
3. Test the health endpoint: `curl http://localhost:8001/health`
4. Check browser console for API errors

