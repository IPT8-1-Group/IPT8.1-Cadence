.PHONY: b bh u s d dv r rh test test-backend test-db
.PHONY: b bh u s d dv r rh test lint e2e

# build
b: test
	docker compose up --build

# build hidden
bh: test
	docker compose up --build -d

# up
u: test
	docker compose up

# stop
s:
	docker compose stop

# down
d: 
	docker compose down

# down with volume
dv:
	docker compose down -v

# restart
r: dv b 

# restart hidden
rh: dv bh 

test-backend:
	docker compose run --rm backend npm test

test-db:
	docker compose exec -T db sh -c 'mariadb -u "$$MARIADB_USER" -p"$$MARIADB_PASSWORD" "$$MARIADB_DATABASE"' < Database/test.sql

test: test-backend test-db

	
rh: dv bh

# frontend tests
test:
	docker compose run --rm --no-deps frontend npm run test:unit -- --run

# frontend lint
lint:
	docker compose run --rm --no-deps frontend npx eslint src/__tests__/ e2e/vue.spec.ts vitest.config.ts

# frontend e2e tests
e2e:
	docker compose run --rm --no-deps frontend npm run test:e2e
