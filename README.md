<p align="center">
  <img src="https://img.shields.io/badge/Python-3.10+-3776AB?style=for-the-badge&logo=python&logoColor=white" />
  <img src="https://img.shields.io/badge/Flask-3.x-000000?style=for-the-badge&logo=flask&logoColor=white" />
  <img src="https://img.shields.io/badge/Leaflet.js-199900?style=for-the-badge&logo=leaflet&logoColor=white" />
  <img src="https://img.shields.io/badge/OpenStreetMap-7EBC6F?style=for-the-badge&logo=openstreetmap&logoColor=white" />
  <img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" />
</p>

<h1 align="center">🧭 Shortest Path Finder</h1>

<p align="center">
  <strong>An interactive web application that finds the shortest driving route between two locations using real-world map data.</strong>
</p>

<p align="center">
  Built with Flask, Leaflet.js, and the OSRM routing engine on top of OpenStreetMap data.
</p>

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🗺️ **Interactive Map** | Click anywhere on the map to set start & end points |
| 🔍 **Search by Name** | Type location names (cities, landmarks, addresses) to geocode them |
| 📍 **GPS Location** | Use your device's GPS to set your current location as a waypoint |
| 🛣️ **Shortest Path** | Computes the optimal driving route via OSRM |
| 📏 **Distance Calculation** | Displays total route distance using the Haversine formula |
| 🌙 **Dark Theme** | Sleek dark UI out of the box |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────┐
│                     Browser                         │
│  ┌───────────┐  ┌──────────┐  ┌──────────────────┐ │
│  │ Leaflet   │  │ Nominatim│  │ User Interface   │ │
│  │ Map Tiles │  │ Geocoding│  │ (HTML/CSS/JS)    │ │
│  └─────┬─────┘  └────┬─────┘  └────────┬─────────┘ │
│        │              │                 │           │
└────────┼──────────────┼─────────────────┼───────────┘
         │              │                 │
         ▼              ▼                 ▼
  ┌──────────┐  ┌──────────────┐  ┌──────────────┐
  │   OSM    │  │  Nominatim   │  │  Flask API   │
  │  Tiles   │  │   Server     │  │  /route      │
  └──────────┘  └──────────────┘  └──────┬───────┘
                                         │
                                         ▼
                                  ┌──────────────┐
                                  │  OSRM Public │
                                  │  Router API  │
                                  └──────────────┘
```

---

## 📁 Project Structure

```
GoogleMaps_prototype/
├── app.py                 # Flask backend — serves UI & proxies routing API
├── requirements.txt       # Python dependencies
├── templates/
│   └── index.html         # Main HTML page
├── static/
│   ├── map.js             # Leaflet map logic, geocoding & route rendering
│   └── style.css          # Dark-themed responsive styles
├── .gitignore
├── LICENSE
└── README.md
```

---

## 🚀 Quick Start

### Prerequisites

- Python 3.10+
- pip

### Installation

```bash
# Clone the repository
git clone https://github.com/kathanCodes/GoogleMaps_prototype.git
cd GoogleMaps_prototype

# Create a virtual environment
python3 -m venv myenv
source myenv/bin/activate        # Linux/macOS
# myenv\Scripts\activate         # Windows

# Install dependencies
pip install -r requirements.txt

# Run the app
python3 app.py
```

Open **http://127.0.0.1:5000** in your browser.

---

## 🎮 Usage

1. **Click two points** on the map — or type location names in the search bar
2. Click **🧮 Find Shortest Path** to compute the route
3. The route appears on the map with the total distance displayed
4. Use **📍 Use My Location** to set your GPS position as a waypoint
5. Click **🔄 Reset** to start over

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Backend** | [Flask](https://flask.palletsprojects.com/) | Lightweight Python web server |
| **Frontend** | [Leaflet.js](https://leafletjs.com/) | Interactive map rendering |
| **Map Tiles** | [OpenStreetMap](https://www.openstreetmap.org/) | Free, open-source map data |
| **Routing** | [OSRM](http://project-osrm.org/) | Open Source Routing Machine |
| **Geocoding** | [Nominatim](https://nominatim.org/) | Address → coordinates lookup |

---

## 📦 API Endpoints

| Method | Endpoint | Body | Response |
|--------|----------|------|----------|
| `GET` | `/` | — | Serves the map UI |
| `POST` | `/route` | `{ "start": [lng, lat], "end": [lng, lat] }` | GeoJSON route geometry |

---

## 🌐 Deployment

### Deploy to Render (Free)

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → **New Web Service**
3. Connect your repo and set:
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `gunicorn app:app --bind 0.0.0.0:$PORT`
4. Deploy 🚀

### Deploy to Docker

```bash
docker build -t shortest-path-finder .
docker run -p 5000:5000 shortest-path-finder
```

---

## 🤝 Contributing

Contributions are welcome! Feel free to open issues or submit pull requests.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

<p align="center">
  Made with ❤️ by <a href="https://github.com/kathanCodes">kathanCodes</a>
</p>
