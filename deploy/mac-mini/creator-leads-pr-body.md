<!-- claude-projects-attribution: {"github_login":"jasonzoidclawd-rgb"} -->
_Requested by **Jason** · [project thread](https://claude.ai/code/project/chan_01JTNGGXeVdrLfqfV9H3gHsU?thread=cmsg_01JTNGGXeVdrLfqfV9H3gHsUE3hSm3x32NCcTJVqnjTvHv)_

## What

Automatic run of the creator watcher on the Mac mini (`deploy/mac-mini/creator-watch.sh`):
new uploads from the creators in `data/creators/sources.json` (26.22 and newer) were read
from their burned-in subtitles and turned into claims in `data/creators/claims.json`
by the `creator-distill` skill. Each claim is our own paraphrase with video id + time,
checked against CommunityDragon, ARAMKit or wiki data; play-only claims are `needs_test`
and listed in the knowledge base §8. Win rates and opinions are dropped.

Nothing here changes the site. Review the new rows, then merge; the run keeps adding
commits to this PR until it is merged.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
