# Local development without Docker. Settings come from ./.env.
ENV = set -ea; if [ -f ./.env ]; then . ./.env; fi; set +a;

.PHONY: check setup setup-mobile migrate backend frontend lint test check-mobile test-integration up down

check:
	@node -v
	@node -e 'if (Number(process.versions.node.split(".")[0]) < 24) { console.error("Use Node 24 or newer"); process.exit(1); }'
	@yarn -v
	@psql --version
	@redis-server --version

setup:
	cd backend && yarn install --frozen-lockfile
	cd frontend && yarn install --frozen-lockfile

# The mobile app. Needs Flutter 3.50.1.
setup-mobile:
	cd mobile && flutter pub get --enforce-lockfile

migrate:
	$(ENV) cd backend && yarn migrate

backend:
	$(ENV) cd backend && yarn dev

frontend:
	$(ENV) cd frontend && yarn start

lint:
	cd backend && yarn lint
	cd frontend && yarn lint

test:
	cd backend && yarn test && yarn test:security
	cd frontend && yarn test:ember

check-mobile:
	cd mobile && flutter analyze --no-fatal-infos && flutter test

# The web and mobile apps against the real API. Needs Chrome and Flutter.
test-integration:
	cd backend && yarn test:integration web
	cd backend && yarn test:integration mobile

up:
	docker compose up -d --build

down:
	docker compose down
