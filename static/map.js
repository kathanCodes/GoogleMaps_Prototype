/* map.js */

// --- Constants & Config ---
const START_COLOR = '#3b82f6';
const END_COLOR = '#ef4444';
const ROUTE_COLOR = '#3b82f6';
const ROUTE_WEIGHT = 6;
const MAP_CENTER = [26.2389, 73.0243]; // Jodhpur default

// --- State ---
let markers = []; // Should hold exactly 0, 1, or 2 markers
let polyline = null;
let mapInstance = null;
let isMobileSidebarOpen = true; // Open initially

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  initMap();
  setupEventListeners();
  checkMobile();
});

function initMap() {
  mapInstance = L.map('map', {
    center: MAP_CENTER,
    zoom: 10,
    zoomControl: false, // Will add it custom
    minZoom: 3,
    maxZoom: 18
  });

  // Add zoom control at bottom right (above mobile toggle)
  L.control.zoom({
    position: 'bottomright'
  }).addTo(mapInstance);

  // Dark mode map tiles (CartoDB Dark Matter) for better look
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20
  }).addTo(mapInstance);

  // Map Click Event
  mapInstance.on('click', function(e) {
    handleMapClick(e.latlng);
  });
}

function setupEventListeners() {
  // Swap button
  document.getElementById('swap-btn').addEventListener('click', swapLocations);

  // Enter key support for inputs
  const startInput = document.getElementById('start-input');
  const endInput = document.getElementById('end-input');

  startInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') endInput.focus();
  });
  endInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') searchByName();
  });

  // Mobile toggle
  document.getElementById('mobile-toggle').addEventListener('click', toggleSidebar);

  // Close sidebar on map click (mobile)
  mapInstance.on('dragstart', () => {
    if(window.innerWidth <= 768 && isMobileSidebarOpen) {
      toggleSidebar();
    }
  });
}

// --- Map Interactions ---

function handleMapClick(latlng) {
  if (markers.length >= 2) {
    showToast('Only two points allowed. Resetting...', 'error');
    resetSelection();
    // Add the new point immediately after reset
    addMarker(latlng, 0);
    return;
  }

  addMarker(latlng, markers.length);

  // Auto-find path if 2 points are selected
  if (markers.length === 2) {
    findPath();
  }
}

function addMarker(latlng, index) {
  const isStart = index === 0;
  const color = isStart ? START_COLOR : END_COLOR;
  const label = isStart ? 'A' : 'B';

  // Create custom icon
  const icon = L.divIcon({
    className: 'custom-marker',
    html: `<div style="background-color: ${color}; width: 30px; height: 30px; border-radius: 50%; border: 3px solid white; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; box-shadow: 0 4px 10px rgba(0,0,0,0.5);">${label}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15] // Center anchor
  });

  const marker = L.marker(latlng, { icon }).addTo(mapInstance);
  marker.bindTooltip(isStart ? 'Start Point' : 'Destination', {
    direction: 'top',
    offset: [0, -10],
    className: 'custom-tooltip'
  });

  markers.push({ latlng, marker, isStart });

  // Update inputs if they are empty
  reverseGeocode(latlng, isStart);
}

// --- Geocoding ---

async function reverseGeocode(latlng, isStart) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latlng.lat}&lon=${latlng.lng}&zoom=14`);
    const data = await res.json();
    if (data && data.display_name) {
      // Simplify name (take first 2 parts)
      const parts = data.display_name.split(',');
      const simpleName = parts.slice(0, 2).join(',').trim();

      const inputId = isStart ? 'start-input' : 'end-input';
      document.getElementById(inputId).value = simpleName;
    }
  } catch (err) {
    console.error("Reverse geocoding failed", err);
  }
}

async function searchByName() {
  const startInput = document.getElementById("start-input").value.trim();
  const endInput = document.getElementById("end-input").value.trim();

  if (!startInput || !endInput) {
    showToast("Please enter both locations", "error");
    return;
  }

  showLoading(true, "Searching locations...");

  try {
    // Geocode Start
    const startRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(startInput)}`);
    const startData = await startRes.json();
    if (startData.length === 0) throw new Error(`Could not find: ${startInput}`);

    // Geocode End
    const endRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(endInput)}`);
    const endData = await endRes.json();
    if (endData.length === 0) throw new Error(`Could not find: ${endInput}`);

    // Reset and add new markers
    resetMapLayers();

    const startLatLng = L.latLng(parseFloat(startData[0].lat), parseFloat(startData[0].lon));
    const endLatLng = L.latLng(parseFloat(endData[0].lat), parseFloat(endData[0].lon));

    addMarker(startLatLng, 0);
    addMarker(endLatLng, 1);

    // Fit bounds to show both
    mapInstance.fitBounds(L.latLngBounds(startLatLng, endLatLng), { padding: [50, 50] });

    // Find path
    await findPath();

  } catch (error) {
    showToast(error.message, "error");
    showLoading(false);
  }
}

// --- Routing ---

async function findPath() {
  if (markers.length < 2) {
    showToast("Please select 2 points on the map", "error");
    return;
  }

  showLoading(true, "Calculating optimal route...");
  
  if (window.innerWidth <= 768 && isMobileSidebarOpen) {
    toggleSidebar(); // Hide sidebar on mobile while calculating
  }

  const start = [markers[0].latlng.lng, markers[0].latlng.lat];
  const end = [markers[1].latlng.lng, markers[1].latlng.lat];

  try {
    const response = await fetch('/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start, end })
    });

    const data = await response.json();

    if (data.coordinates) {
      if (polyline) mapInstance.removeLayer(polyline);

      // Draw polyline with animation effect (using dashArray)
      polyline = L.geoJSON({
        type: 'LineString',
        coordinates: data.coordinates
      }, {
        style: {
          color: ROUTE_COLOR,
          weight: ROUTE_WEIGHT,
          opacity: 0.8,
          lineCap: 'round',
          lineJoin: 'round'
        }
      }).addTo(mapInstance);

      // Add a glow effect underneath
      const glowPolyline = L.geoJSON({
        type: 'LineString',
        coordinates: data.coordinates
      }, {
        style: {
          color: ROUTE_COLOR,
          weight: ROUTE_WEIGHT + 6,
          opacity: 0.3,
          lineCap: 'round',
          lineJoin: 'round'
        }
      }).addTo(mapInstance);

      // Group them to manage easily
      polyline = L.featureGroup([glowPolyline, polyline]).addTo(mapInstance);

      // Fit map to route
      mapInstance.fitBounds(polyline.getBounds(), {
        paddingTopLeft: [window.innerWidth > 768 ? 400 : 20, 20], // Offset for sidebar on desktop
        paddingBottomRight: [20, 20]
      });

      // Calculate distance
      const distanceKm = computeRouteDistance(data.coordinates);
      
      // Calculate estimated time (assuming avg 50 km/h)
      const durationHours = distanceKm / 50;
      const durationFormatted = formatDuration(durationHours);

      // Update UI
      document.getElementById('distance-value').innerText = `${distanceKm.toFixed(1)} km`;
      document.getElementById('duration-value').innerText = durationFormatted;
      
      document.getElementById('instructions').style.display = 'none';
      document.getElementById('route-info').classList.add('active');
      
      if(window.innerWidth <= 768) {
          setTimeout(toggleSidebar, 1000); // Re-open sidebar to show results
      }

      showToast("Route found successfully!");
    } else {
      throw new Error("No route found between these points.");
    }
  } catch (error) {
    showToast(error.message || "Failed to calculate route", "error");
  } finally {
    showLoading(false);
  }
}

// --- Utilities ---

function resetSelection() {
  resetMapLayers();
  document.getElementById("start-input").value = "";
  document.getElementById("end-input").value = "";
  
  document.getElementById('route-info').classList.remove('active');
  document.getElementById('instructions').style.display = 'flex';
  
  showToast("Selection reset");
}

function resetMapLayers() {
  markers.forEach(m => mapInstance.removeLayer(m.marker));
  markers = [];

  if (polyline) {
    mapInstance.removeLayer(polyline);
    polyline = null;
  }
}

function swapLocations() {
  const startInput = document.getElementById('start-input');
  const endInput = document.getElementById('end-input');
  
  const temp = startInput.value;
  startInput.value = endInput.value;
  endInput.value = temp;

  if (markers.length === 2) {
    const tempMarker = markers[0].latlng;
    markers[0].latlng = markers[1].latlng;
    markers[1].latlng = tempMarker;
    
    // Redraw markers
    const m0 = markers[0];
    const m1 = markers[1];
    
    resetMapLayers();
    addMarker(m0.latlng, 0);
    addMarker(m1.latlng, 1);
    
    findPath();
  }
}

function useMyLocation() {
  if (!navigator.geolocation) {
    showToast("Geolocation is not supported by your browser", "error");
    return;
  }

  showLoading(true, "Finding your location...");

  navigator.geolocation.getCurrentPosition(position => {
    const { latitude, longitude } = position.coords;
    const latlng = L.latLng(latitude, longitude);

    if (markers.length >= 2) {
       resetSelection();
    }
    
    addMarker(latlng, markers.length);
    mapInstance.setView(latlng, 14);
    
    if(markers.length === 2) {
        findPath();
    }

    showLoading(false);
    showToast("Location acquired");
  }, (err) => {
    showLoading(false);
    showToast("Unable to retrieve your location", "error");
  }, {
    enableHighAccuracy: true,
    timeout: 5000
  });
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) ** 2 +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function computeRouteDistance(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1];
    const [lon2, lat2] = coords[i];
    total += haversine(lat1, lon1, lat2, lon2);
  }
  return total;
}

function formatDuration(hours) {
    if (hours < 1) {
        const mins = Math.round(hours * 60);
        return `${mins} min`;
    }
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

// --- UI Helpers ---

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  isMobileSidebarOpen = !isMobileSidebarOpen;
  
  if (isMobileSidebarOpen) {
    sidebar.classList.add('open');
  } else {
    sidebar.classList.remove('open');
  }
}

function checkMobile() {
  if (window.innerWidth <= 768) {
    const sidebar = document.getElementById('sidebar');
    // Start closed on mobile to show the map first
    isMobileSidebarOpen = false;
    sidebar.classList.remove('open');
  }
}

function showLoading(show, text = "Loading...") {
  const overlay = document.getElementById('loading-overlay');
  if (show) {
    overlay.querySelector('span').innerText = text;
    overlay.classList.add('active');
  } else {
    overlay.classList.remove('active');
  }
}

let toastTimeout;
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toast-message');
  
  msgEl.innerText = message;
  
  if (type === 'error') {
    toast.classList.add('error');
    document.getElementById('toast-icon').innerText = '!';
  } else {
    toast.classList.remove('error');
    document.getElementById('toast-icon').innerText = '✓';
  }
  
  toast.classList.add('show');
  
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}
