.PHONY: b bh u s d dv r rh test test-frontend test-backend test-db lint e2e unittest-backend unittest-frontend integrationtest-frontend prod-test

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

unittest-frontend:
	docker compose run --rm --no-deps frontend npm run test:unit -- --run

integrationtest-frontend:
	node Frontend/scripts/run-integration.mjs

# frontend tests
test-frontend: lint unittest-frontend

test-backend:
	docker compose run --rm -e TEST_DB_HOST=db -e TEST_DB_PORT=3306 -e TEST_DB_USER=root -e TEST_DB_PASSWORD=cadence_root_password backend npm test

unittest-backend: 
	cd Backend && npm run test:unit

test-db:
ifeq ($(OS),Windows_NT)
	cmd.exe /d /c docker compose exec -T db sh -c "exec mariadb --batch --raw --skip-column-names -u \"$$MARIADB_USER\" -p\"$$MARIADB_PASSWORD\" \"$$MARIADB_DATABASE\"" < Database\test.sql
else
	docker compose exec -T db sh -c 'exec mariadb --batch --raw --skip-column-names -u "$$MARIADB_USER" -p"$$MARIADB_PASSWORD" "$$MARIADB_DATABASE"' < Database/test.sql
endif

test: test-backend test-frontend test-db

# frontend lint
lint:
	docker compose run --rm --no-deps frontend npx eslint src/__tests__/ e2e/vue.spec.ts vitest.config.ts

prod-test:
	cd ./Frontend && npx playwright test --config playwright.production.config.ts

prod-test-headed:
	cd ./Frontend && npm run test:production -- --headed

# frontend e2e tests
e2e:
	docker compose run --rm --no-deps frontend npm run test:e2e
