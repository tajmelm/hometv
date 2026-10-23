ARG BUILD_FROM
FROM $BUILD_FROM

# Server uses only the Python standard library – no pip packages needed.
# openssl creates the certificate for the Hisense installer page.
RUN apk add --no-cache python3 openssl

COPY app /app

CMD ["python3", "-u", "/app/server.py"]
