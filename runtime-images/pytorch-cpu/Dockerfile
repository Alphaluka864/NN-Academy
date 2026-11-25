FROM python:3.11.2-slim-bullseye

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONNOUSERSITE=1

RUN pip install --no-cache-dir \
      --index-url https://download.pytorch.org/whl/cpu \
      torch==2.4.1 \
      numpy==1.26.4 \
    && mkdir -p /sandbox/workspace /sandbox/inputs /sandbox/outputs \
    && chown -R 65534:65534 /sandbox

WORKDIR /sandbox
USER 65534:65534
ENTRYPOINT ["python3", "-I"]
