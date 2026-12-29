.PHONY: test tests harness lint typecheck graph-validate smoke

# pnpm does not touch node_modules/.modules.yaml on a no-op install, so the stamp is ours.
node_modules/.install.stamp: pnpm-lock.yaml
	pnpm install --frozen-lockfile
	touch $@

lint: node_modules/.install.stamp
	pnpm lint

typecheck: node_modules/.install.stamp
	pnpm typecheck

graph-validate: node_modules/.install.stamp
	pnpm graph validate graph/

test: node_modules/.install.stamp
	pnpm test

tests: test

smoke: node_modules/.install.stamp
	node apps/api/smoke/sources.ts

harness: lint typecheck graph-validate test
