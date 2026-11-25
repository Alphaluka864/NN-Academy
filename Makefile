.PHONY: install dev start build lint test test-simulation test-security test-resilience test-operations test-delivery test-standards test-environment test-governance preflight db-push smoke dr-verify qa-gate clean

install:
	npm install

dev:
	npm run dev

start:
	npm run start

build:
	npm run build

lint:
	npm run lint

test:
	npx tsx --test --test-force-exit tests/*.test.ts

test-simulation:
	npm run test:simulation

test-security:
	npm run test:security

test-resilience:
	npm run test:resilience

test-operations:
	npm run test:operations

test-delivery:
	npm run test:delivery

test-standards:
	npm run test:standards

test-environment:
	npm run test:environment

test-governance:
	npm run test:governance

preflight:
	node infrastructure/scripts/dev-preflight.mjs

db-push:
	npx drizzle-kit push

smoke:
	node infrastructure/scripts/smoke-test.mjs --base-url http://127.0.0.1:3000

dr-verify:
	node infrastructure/scripts/backup-and-restore-verify.mjs

qa-gate:
	npm run qa:gate

clean:
	npm run clean
