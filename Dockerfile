# Claude Code CLI, used when the AI connects through a Claude subscription.
FROM node:22-alpine AS claude-cli
RUN npm install -g @anthropic-ai/claude-code@2.1.347

FROM alpine:3.24

# Install necessary packages
RUN apk --no-cache add ca-certificates tzdata libgcc libstdc++
COPY --from=claude-cli /usr/local/lib/node_modules/@anthropic-ai/claude-code/bin/claude.exe /usr/local/bin/claude

# Set the working directory to /libredesk
WORKDIR /libredesk

# Copy necessary files
COPY libredesk .
COPY config.sample.toml config.toml

# Expose port 9000 for the application
EXPOSE 9000

# Set the default command to run the libredesk binary
CMD ["./libredesk"]
