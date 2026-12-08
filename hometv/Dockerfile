ARG BUILD_FROM
FROM $BUILD_FROM

# android-tools (adb) installs the app on Android TV / Fire TV,
# paho-mqtt talks to Hisense/VIDAA TVs (pairing + app install),
# ffmpeg converts AC3/EAC3 sound of live channels for TVs that cannot play it,
# openssl makes the certificate for the Hisense (alt) install page (https://vidaahub.com).
RUN apk add --no-cache python3 py3-paho-mqtt ffmpeg android-tools openssl

COPY app /app

CMD ["python3", "-u", "/app/server.py"]
