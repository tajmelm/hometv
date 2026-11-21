ARG BUILD_FROM
FROM $BUILD_FROM

# Server uses only the Python standard library – no pip packages needed.
# openssl creates the certificate for the Hisense installer page,
# ffmpeg converts AC3/EAC3 sound of live channels for TVs that cannot play it.
RUN apk add --no-cache python3 openssl ffmpeg

COPY app /app

CMD ["python3", "-u", "/app/server.py"]
