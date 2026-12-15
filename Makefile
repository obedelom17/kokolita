.PHONY: install demo broker run sim test

install:
	pip install -e ".[dev]"

demo:
	python -m smartwaste demo

broker:
	docker compose up -d mosquitto

run:
	uvicorn smartwaste.api:app --reload --port 8000

sim:
	python -m smartwaste.simulator

test:
	pytest -q
