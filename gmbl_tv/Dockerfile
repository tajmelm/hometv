ARG BUILD_FROM
FROM $BUILD_FROM

# Server uses only the Python standard library – no pip packages needed.
RUN apk add --no-cache python3

COPY app /app

CMD ["python3", "-u", "/app/server.py"]
