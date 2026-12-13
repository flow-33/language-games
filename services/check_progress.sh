#!/bin/bash
# Monitor TTS service loading progress by tracking memory usage

MODEL_SIZE_GB=5.6  # Approximate model size in GB
BASE_MEMORY_MB=500  # Base memory before model loading

echo "Monitoring TTS service loading progress..."
echo "Model size: ~${MODEL_SIZE_GB} GB"
echo ""

while true; do
    # Get process info
    PID=$(ps aux | grep "tts_service.py" | grep -v grep | awk '{print $2}' | head -1)
    
    if [ -z "$PID" ]; then
        echo "TTS service process not found. Is it running?"
        break
    fi
    
    # Get memory usage in MB
    MEMORY_MB=$(ps -o rss= -p $PID 2>/dev/null | awk '{print $1/1024}')
    
    if [ -z "$MEMORY_MB" ]; then
        echo "Could not read process memory. Process may have finished loading."
        break
    fi
    
    # Calculate estimated progress
    MEMORY_GB=$(echo "scale=2; $MEMORY_MB / 1024" | bc)
    ESTIMATED_LOADED_GB=$(echo "scale=2; $MEMORY_MB - $BASE_MEMORY_MB" | bc | awk '{if ($1 < 0) print 0; else print $1}')
    ESTIMATED_LOADED_GB=$(echo "scale=2; $ESTIMATED_LOADED_GB / 1024" | bc)
    
    # Estimate percentage (rough approximation)
    if (( $(echo "$MEMORY_GB < 1.0" | bc -l) )); then
        PERCENT="0-10%"
        STATUS="Initializing..."
    elif (( $(echo "$MEMORY_GB < 2.0" | bc -l) )); then
        PERCENT="10-30%"
        STATUS="Loading model structure..."
    elif (( $(echo "$MEMORY_GB < 4.0" | bc -l) )); then
        PERCENT="30-60%"
        STATUS="Loading model weights..."
    elif (( $(echo "$MEMORY_GB < 6.0" | bc -l) )); then
        PERCENT="60-90%"
        STATUS="Loading model weights..."
    elif (( $(echo "$MEMORY_GB < 7.0" | bc -l) )); then
        PERCENT="90-95%"
        STATUS="Finalizing..."
    else
        PERCENT="95-100%"
        STATUS="Almost ready..."
    fi
    
    # Check if model is loaded via health endpoint
    HEALTH=$(curl -s http://localhost:8001/health 2>/dev/null)
    if echo "$HEALTH" | grep -q '"model_loaded":true'; then
        echo "✅ Model fully loaded! Memory: ${MEMORY_GB} GB"
        break
    fi
    
    # Display status
    echo -ne "\rMemory: ${MEMORY_GB} GB | Estimated: ${PERCENT} | ${STATUS}     "
    
    sleep 2
done

echo ""
echo "Done monitoring."

