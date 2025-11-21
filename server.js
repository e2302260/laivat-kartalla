const express = require("express");
const path = require("path");
const app = express();


// Salli frontend-kutsut (kaikkialta)
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  next();
});

app.use(express.static(path.join(__dirname, "public")));

// Kaupungin nimi koordinaateista
async function getCity(lat, lng) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
  );
  const data = await response.json();
  return data.address?.city || data.address?.town || "Tuntematon";
}

// Säätiedot koordinaateista
async function getWeather(lat, lng) {
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`
  );
  const data = await response.json();
  return {
    temperature: Math.round(data.current_weather.temperature),
    description: data.current_weather.weathercode < 3 ? "selkeää" : "pilvistä",
  };
}

// Hakee laivat Digitrafficin meri-APIsta

async function fetchShips() {

  const tenMinutesAgo = Date.now() - 10 * 60 * 1000;

  const url = `https://meri.digitraffic.fi/api/ais/v1/locations?from=${tenMinutesAgo}`;
  const response = await fetch(url);
  const data = await response.json();

  const features = data.features || [];

  // Filtteröidään vain liikkuvat laivat
  const movingShips = features.filter(
    (feature) => (feature.properties?.sog || 0) > 0.5
  );

  // Muutetaan muotoon, joka on helpompi käyttää frontissa
  const ships = movingShips.map((feature) => {
    const props = feature.properties || {};
    const coords = feature.geometry?.coordinates || [0, 0];

    const sog = props.sog || 0; // speed over ground, solmuina
    const speedKmh = Math.round(sog * 1.852); // solmut → km/h

    return {
      mmsi: props.mmsi, // laivan tunniste
      name: props.name || "Tuntematon laiva",
      sog, // solmuina
      speedKmh, // km/h
      timestamp: props.timestamp,
      coordinates: {
        lon: coords[0],
        lat: coords[1],
      },
    };
  });

  return ships;
}

// Kaikki laivat (kuten /api/trains, mutta laivoille)
app.get("/api/ships", async (req, res) => {
  try {
    const ships = await fetchShips();
    res.json(ships);
  } catch (err) {
    console.error("Virhe haettaessa laivoja:", err);
    res.status(500).json({ error: "Virhe haettaessa laivoja" });
  }
});

// Laivojen määrä (kuten /api/trains/count)
app.get("/api/ships/count", async (req, res) => {
  try {
    const ships = await fetchShips();
    res.json({ count: ships.length });
  } catch (err) {
    console.error("Virhe haettaessa laivojen määrää:", err);
    res.status(500).json({ error: "Virhe haettaessa laivojen määrää" });
  }
});

// Nopein laiva (kuten /api/trains/fastest)
app.get("/api/ships/fastest", async (req, res) => {
  try {
    const ships = await fetchShips();

    if (!ships.length) {
      return res.status(404).json({ error: "Yhtään laivaa ei löytynyt" });
    }

    // Etsi nopein laiva km/h mukaan
    const fastest = ships.reduce((fastest, current) => {
      if (!fastest) return current;
      return current.speedKmh > fastest.speedKmh ? current : fastest;
    }, null);

    res.json(fastest);
  } catch (err) {
    console.error("Virhe haettaessa nopeinta laivaa:", err);
    res.status(500).json({ error: "Virhe haettaessa nopeinta laivaa" });
  }
});

// Yksi laiva + kaupunki + sää (kuten /api/trains/:id, mutta mmsi)
app.get("/api/ships/:mmsi", async (req, res) => {
  try {
    const ships = await fetchShips();
    const mmsi = Number(req.params.mmsi);

    const ship = ships.find((s) => s.mmsi === mmsi);

    if (!ship) {
      return res.status(404).json({ error: "Laivaa ei löytynyt" });
    }

    const { lat, lon } = ship.coordinates;

    const city = await getCity(lat, lon);
    const weather = await getWeather(lat, lon);

    res.json({
      ...ship,
      city,
      weather,
    });
  } catch (err) {
    console.error("Virhe haettaessa yksittäistä laivaa:", err);
    res.status(500).json({ error: "Virhe haettaessa laivaa" });
  }
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "laivat.html"));
});

app.listen(3000, () => {
  console.log("Laiva-backend käynnissä: http://localhost:3000");
  console.log("Esim: http://localhost:3000/api/ships");
});
