.PHONY: test tests harness lint typecheck

node_modules/.modules.yaml: pnpm-lock.yaml
	pnpm install --frozen-lockfile

lint: node_modules/.modules.yaml
	pnpm lint

typecheck: node_modules/.modules.yaml
	pnpm typecheck

test: node_modules/.modules.yaml
	pnpm test

tests: test

harness: lint typecheck test
