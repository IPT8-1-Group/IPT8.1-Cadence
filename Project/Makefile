.PHONY: b bh u s d dv r rh test test-backend test-db

# build
b: 
	docker compose up --build

# build hidden
bh:
	docker compose up --build -d

# up
u: 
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

	
