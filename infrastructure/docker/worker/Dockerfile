# Hardened non-root Python execution worker image aligned with docker/execution-worker-policy.json
FROM python:3.11.2-slim-bullseye

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONNOUSERSITE=1 \
    MPLCONFIGDIR=/tmp

RUN groupadd -g 65534 nna_sandbox || true \
    && useradd -u 65534 -g 65534 -M -s /usr/sbin/nologin nna_runner || true \
    && mkdir -p /sandbox/workspace /sandbox/inputs /sandbox/outputs \
    && chown -R 65534:65534 /sandbox

WORKDIR /sandbox
USER 65534:65534

ENTRYPOINT ["python3", "-I"]
