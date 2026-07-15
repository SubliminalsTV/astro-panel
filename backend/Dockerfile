FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY astropanel ./astropanel

EXPOSE 8000
CMD ["uvicorn", "astropanel.main:app", "--host", "0.0.0.0", "--port", "8000"]
