#!/bin/bash
# Start the EGTTS TTS service

# Check if Python is available
if ! command -v python3 &> /dev/null; then
    echo "Error: Python 3 is not installed"
    exit 1
fi

# Check if virtual environment exists, create if not
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

# Activate virtual environment
source venv/bin/activate

# Install dependencies if needed
if [ ! -f "venv/.deps_installed" ]; then
    echo "Installing dependencies (this may take a while)..."
    pip3 install -r requirements.txt
    touch venv/.deps_installed
fi

# Check if model directory exists
if [ ! -d "models/EGTTS-V0.1" ]; then
    echo "Warning: Model directory not found at ./models/EGTTS-V0.1"
    echo "Please download the model from: https://huggingface.co/OmarSamir/EGTTS-V0.1"
    echo "You can use: git lfs install && git clone https://huggingface.co/OmarSamir/EGTTS-V0.1 ./models/EGTTS-V0.1"
    echo ""
    echo "Starting service anyway (will fail if model is not available)..."
fi

# Start the service
echo "Starting EGTTS service on port 8001..."
python3 tts_service.py

