docker build -t node-alpine:latest -f Dockerfile.Nodejs .

docker tag node-alpine:latest thofa/distribution_repo:node

docker push thofa/distribution_repo:node

fly apps create $APP_NAME

fly secrets set APP_NAME="$APP_NAME"  API_TOKEN="$API_TOKEN" --app $APP_NAME

fly deploy

fly scale count 1 --app $APP_NAME

wget -qO- https://$APP_NAME.fly.dev/




