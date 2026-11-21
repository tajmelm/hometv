ARG BUILD_FROM
FROM $BUILD_FROM

# paho-mqtt talks to Hisense/VIDAA TVs (pairing + app install),
# ffmpeg converts AC3/EAC3 sound of live channels for TVs that cannot play it.
RUN apk add --no-cache python3 py3-paho-mqtt ffmpeg

COPY app /app

CMD ["python3", "-u", "/app/server.py"]
