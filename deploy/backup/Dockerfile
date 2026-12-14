FROM postgres:16-alpine
RUN apk add --no-cache aws-cli tzdata
COPY --chmod=755 backup.sh /usr/local/bin/backup.sh
COPY --chmod=755 run.sh /usr/local/bin/run.sh
CMD ["/usr/local/bin/run.sh"]
