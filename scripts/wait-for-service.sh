#!/bin/bash
# Wait for a service to be available
# Usage: ./wait-for-service.sh <url> <timeout_seconds>

URL=${1:-http://localhost:6300}
TIMEOUT=${2:-60}
COUNTER=0

echo "⏳ Waiting for $URL to be ready..."

until curl -s -f -o /dev/null "$URL" || [ $COUNTER -eq $TIMEOUT ]; do
    printf '.'
    sleep 1
    COUNTER=$((COUNTER + 1))
done

echo ""

if [ $COUNTER -eq $TIMEOUT ]; then
    echo "❌ Timeout waiting for $URL"
    exit 1
fi

echo "✅ Service at $URL is ready!"
