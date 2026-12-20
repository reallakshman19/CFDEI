FROM kitware/trame:py3.10-glvnd
WORKDIR /app
COPY viewer.py .
EXPOSE 8080
CMD ["python3", "viewer.py", "--server", "--host", "0.0.0.0", "--port", "8080"]
