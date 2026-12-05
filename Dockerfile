# The scoring job (jobs/ingest.py) for Cloud Run jobs. Standard library only.
FROM python:3.12-slim
WORKDIR /app
COPY sic_engine ./sic_engine
COPY config ./config
COPY jobs ./jobs
RUN pip install --no-cache-dir certifi
ENV PYTHONUNBUFFERED=1
CMD ["python", "jobs/ingest.py"]
