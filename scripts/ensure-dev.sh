#!/bin/bash
# ensure-dev.sh — гарантировать живой next dev (reaper песочницы убивает процессы).
cd /home/z/my-project || exit 1

ensure() {
  if ! pgrep -f "next dev" > /dev/null 2>&1; then
    NODE_OPTIONS="--max-old-space-size=1792" setsid nohup bun run dev >> /tmp/next-dev.log 2>&1 < /dev/null &
    disown
    sleep 2
  fi
  for i in $(seq 1 60); do
    code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/health --max-time 5 2>/dev/null)
    [ "$code" = "200" ] && return 0
    sleep 2
  done
  return 1
}

ensure
code=$(curl -s -o /dev/null -w "%{http_code}" "$1" --max-time 150 2>/dev/null)
echo "$1 -> $code"
[ "$code" = "200" ] || { ensure; code=$(curl -s -o /dev/null -w "%{http_code}" "$1" --max-time 150 2>/dev/null); echo "$1 retry -> $code"; }
