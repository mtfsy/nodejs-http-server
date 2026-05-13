docker run -it --rm -v "$(pwd)/source":/app \
    -w /app \
    -p 3000:3000 \
    -e APP_NAME="$APP_NAME" \
    -e API_TOKEN="$API_TOKEN" \
    node:18-alpine \
    node index_express.js 

#docker build -t node-apps -f Dockerfile.Dev .
#docker run -it --rm -v "$(pwd)/source":/app -w /app -e APP_NAME="$APP_NAME" -e API_TOKEN="$API_TOKEN" -p 3000:3000 node-apps