# Sourced by the wasfun.lol Mac mini scripts. Loads a dotenv file (the format
# `vercel env pull` writes: KEY="value", one per line) into the environment
# WITHOUT shell expansion, so a secret containing $ or ` stays literal.
# launchd has no EnvironmentFile, so this is how web-run.sh and deploy.sh get
# the app's settings.
load_env_file() {
  local file=$1 line key val
  [ -r "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|'#'*) continue ;; esac
    key=${line%%=*}
    val=${line#*=}
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    # Strip one pair of surrounding quotes; turn the \n that vercel writes
    # inside double quotes back into newlines.
    if [[ "$val" == \"*\" && ${#val} -ge 2 ]]; then
      val=${val:1:${#val}-2}
      val=${val//\\n/$'\n'}
    elif [[ "$val" == \'*\' && ${#val} -ge 2 ]]; then
      val=${val:1:${#val}-2}
    fi
    export "$key=$val"
  done < "$file"
}
