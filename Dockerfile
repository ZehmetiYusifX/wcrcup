FROM nginx:alpine

# Copy static frontend files
COPY index.html /usr/share/nginx/html/
COPY app.js /usr/share/nginx/html/
COPY style.css /usr/share/nginx/html/
COPY atblogo.jpg /usr/share/nginx/html/
COPY Soccer_player_kicks_purple_ball_202606100248.mp4 /usr/share/nginx/html/

# Replace default nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
