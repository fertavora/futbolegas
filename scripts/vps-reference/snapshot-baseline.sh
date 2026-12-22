#!/bin/bash
# Copia de referencia de ~/apps/litoral-qa/snapshot-baseline.sh
# Ya no es el camino del CI. El push a develop no reescribe ningún dump:
# lee qa-seed.dump y escribe qa-run.dump solo para limpiar después de
# Playwright. Este archivo delega en snapshot-qa-seed.sh.
set -euo pipefail
echo "snapshot-baseline.sh ya no escribe qa-baseline.dump. Delega en snapshot-qa-seed.sh." >&2
exec "$(dirname "$0")/snapshot-qa-seed.sh" "${1:-}"
