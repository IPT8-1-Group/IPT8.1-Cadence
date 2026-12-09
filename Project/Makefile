.PHONY: b bh u s d dv r rh test test-backend test-db

b: 
	docker compose up --build

bh:
	docker compose up --build -d

u: 
	docker compose up

s:
	docker compose stop

d: 
	docker compose down

dv:
	docker compose down -v

r: dv b

rh: dv bh

test-backend:
	docker compose run --rm backend npm test

test-db:
	docker compose exec -T db sh -c 'mariadb -u "$$MARIADB_USER" -p"$$MARIADB_PASSWORD" "$$MARIADB_DATABASE"' < Database/test.sql

test: test-backend test-db