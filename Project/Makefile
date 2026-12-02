.PHONY: b bh d dv r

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
	
