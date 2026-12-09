.PHONY: test lint e2e

test:
	npm run test:unit -- --run

lint:
	npx eslint src/__tests__/ e2e/vue.spec.ts vitest.config.ts

e2e:
	npm run test:e2e
