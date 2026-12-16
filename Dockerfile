FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/* && useradd -u 10001 --create-home findly
COPY requirements*.txt ./
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.8.0 torchvision==0.23.0 && pip install --no-cache-dir -r requirements-ai.txt
COPY server server
COPY static static
RUN mkdir -p /app/data /home/findly/cache && chown -R findly:findly /app/data /home/findly/cache
ENV HF_HOME=/home/findly/cache FINDLY_ENGINE=clip PYTHONDONTWRITEBYTECODE=1
USER findly
EXPOSE 8866
CMD ["python","-m","uvicorn","server.main:app","--host","0.0.0.0","--port","8866","--workers","1"]
