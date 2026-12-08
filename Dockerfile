FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY requirement.txt .
RUN pip install -r requirement.txt

COPY etl/ etl/

CMD ["sh", "etl/run_docker.sh"]
