# College Bus Tracking and Status System

Students see live bus positions and status (Not started, Running, Delayed, Reached) on a map. Buses send GPS updates to a REST API, which pushes changes to browsers over WebSockets. The project is deployed with a full DevOps pipeline.

## Architecture

```
Driver app / simulator --POST /api/buses/:id/location--> Node.js API (Express + Socket.IO + SQLite)
                                                              |  |
                                         WebSocket "bus:update"  |  /metrics
                                                              v  v
                                              Student map page   Prometheus -> Grafana

GitHub push -> GitHub Actions (test -> build image -> push to GHCR -> SSH deploy) -> AWS EC2 (Terraform)
```

## Run locally

Requires Node.js 22.13 or newer (the API uses the built-in `node:sqlite` module, so there is nothing native to compile). Node prints an "experimental" warning for it; that is expected.

```bash
cd backend && npm install && npm start      # http://localhost:3000
node simulator/simulate.js                  # in a second terminal, fake buses
```

Or with Docker: `docker compose up --build`

Set `CENTER_LAT` and `CENTER_LNG` before running the simulator to place the demo buses in your city.

## Tests

```bash
cd backend && npm test
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/buses` | List all buses |
| GET | `/api/buses/:id` | One bus |
| POST | `/api/buses` | Register `{ id, route }` |
| POST | `/api/buses/:id/location` | `{ lat, lng, speed?, status? }` |
| PATCH | `/api/buses/:id/status` | `{ status }` |
| GET | `/health`, `/metrics` | Health check, Prometheus metrics |

Write endpoints need the `x-api-key` header when the `API_KEY` environment variable is set. A Running or Delayed bus with no update for 60 seconds shows as "No signal".

## Deploy to AWS

1. Install Terraform and the AWS CLI, then run `aws configure`.
2. Create an SSH key if you don't have one: `ssh-keygen -t ed25519`
3. Provision the server:
   ```bash
   cd terraform
   terraform init
   terraform apply
   ```
   Note the `public_ip` output.
4. In your GitHub repo, add these Actions secrets:
   - `EC2_HOST`: the public IP
   - `EC2_USER`: `ubuntu`
   - `EC2_SSH_KEY`: contents of your private key
   - `API_KEY`: any long random string
5. Push to `main`. The workflow tests, builds, pushes the image to GHCR, and deploys.
6. Open `http://<public_ip>`. Run the simulator against it:
   `API_URL=http://<public_ip> API_KEY=<key> node simulator/simulate.js`
7. When finished, run `terraform destroy` to avoid charges. Set an AWS billing alert first.

## Monitoring (optional)

```bash
docker compose --profile monitoring up -d
```

Prometheus is at port 9090 and Grafana at port 3001 (login admin/admin). In Grafana add a Prometheus data source with URL `http://prometheus:9090`, then chart `buses_active`, `buses_offline`, and `rate(bus_location_updates_total[1m])`. The `BusOffline` alert in `monitoring/alerts.yml` fires when a running bus stops reporting. On EC2, reach these ports through an SSH tunnel rather than opening them publicly.

## Ideas to extend

- ETA calculation per stop
- Driver login and a driver page that sends the phone's GPS
- Trivy image scanning in the workflow
- Blue/green or rollback on failed health check
