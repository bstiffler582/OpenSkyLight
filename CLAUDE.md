# OpenSkyLight

## Testing

- Don't run the full e2e suite. Run only the suites relevant to the change, by
  name: `npm run build`, then `node scripts/e2e-all.mjs home photo-tile`. The
  names are listed in `scripts/e2e-all.mjs`. CI runs the full offline suite on
  every release.
- The `camera` suite is disabled (`DISABLED` in `scripts/e2e-all.mjs`) because
  the IP camera feature isn't in use. Naming it still runs it.
- Always run `npm run typecheck` and `npm test`; they are quick.
