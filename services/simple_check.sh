#!/bin/bash
# Simple progress checker - just shows memory usage and health status

echo "Checking TTS service status..."
echo ""

# Get process memory
PID=$(ps aux | grep "tts_service.py" | grep -v grep | awk '{print $2}' | head -1)

if [ -z "$PID" ]; then
    echo "❌ TTS service is not running"
    exit 1
fi

MEMORY_MB=$(ps -o rss= -p $PID 2>/dev/null | awk '{printf "%.1f", $1/1024}')
MEMORY_GB=$(ps -o rss= -p $PID 2>/dev/null | awk '{printf "%.2f", $1/1024/1024}')

echo "Process ID: $PID"
echo "Memory Usage: ${MEMORY_MB} MB (${MEMORY_GB} GB)"
echo ""

# Check health endpoint
HEALTH=$(curl -s http://localhost:8001/health 2>/dev/null)
if [ -z "$HEALTH" ]; then
    echo "⚠️  Service not responding to health checks"
    exit 1
fi

echo "Health Status:"
echo "$HEALTH" | python3 -m json.tool 2>/dev/null || echo "$HEALTH"
echo ""

# Estimate based on memory
if (( $(echo "$MEMORY_GB < 1.0" | bc -l 2>/dev/null || echo "1") )); then
    echo "📊 Estimated Progress: 0-20% (Initializing)"
elif (( $(echo "$MEMORY_GB < 2.0" | bc -l 2>/dev/null || echo "1") )); then
    echo "📊 Estimated Progress: 20-40% (Loading structure)"
elif (( $(echo "$MEMORY_GB < 4.0" | bc -l 2>/dev/null || echo "1") )); then
    echo "📊 Estimated Progress: 40-70% (Loading weights)"
elif (( $(echo "$MEMORY_GB < 6.0" | bc -l 2>/dev/null || echo "1") )); then
    echo "📊 Estimated Progress: 70-90% (Loading weights)"
elif (( $(echo "$MEMORY_GB < 7.0" | bc -l 2>/dev/null || echo "1") )); then
    echo "📊 Estimated Progress: 90-95% (Finalizing)"
else
    echo "📊 Estimated Progress: 95-100% (Almost ready)"
fi

