#!/bin/sh
# Runs inside the Docker "etl" container (see docker-compose.yml).
set -e
# Yahoo sometimes fails for a moment, so try up to 3 times
python etl/Extractor.py || { sleep 5; python etl/Extractor.py; } || { sleep 15; python etl/Extractor.py; }
if [ -n "$ALPHAVANTAGE_API_KEY" ]; then
    python etl/Extractor_tBills.py
else
    echo "ALPHAVANTAGE_API_KEY is not set, so Treasury yields were skipped."
fi
