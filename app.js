// DOM Elements

const cityInput = document.getElementById('city-input');
const loading = document.getElementById('loading');
const error = document.getElementById('error');
const weatherSection = document.getElementById('weather-section');
const countrySection = document.getElementById('country-section');
const countryLink = document.getElementById('country-link');
const backButton = document.getElementById('back-button');
const loginBtn = document.getElementById('login-btn');
const logoutBtn = document.getElementById('logout-btn');
const userInfo = document.getElementById('user-info');
const userName = document.getElementById('user-name');
const userAvatar = document.getElementById('user-avatar');
const weatherVideo = document.getElementById('weather-video');
const countryVideo = document.getElementById('country-video');

// Global variables
let currentCountryName = '';
let userToken = null;
let aggregatedData = {};
let currentLayer = 'temp';

// Initialize
document.addEventListener('DOMContentLoaded', function() {
    checkAuthStatus();
    setupEventListeners();
});

function setupEventListeners() {
    if (loginBtn) loginBtn.addEventListener('click', handleLogin);
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

    if (cityInput) {
        cityInput.addEventListener('keypress', function(event) {
            if (event.key === 'Enter') searchData();
        });
    }

    if (!document.getElementById('search-btn')) {
        const searchBtn = document.createElement('button');
        searchBtn.id = 'search-btn';
        searchBtn.className = 'search-btn';
        searchBtn.innerHTML = '<i class="fas fa-search"></i> Search';
        searchBtn.addEventListener('click', searchData);
        if (cityInput && cityInput.parentNode) cityInput.parentNode.appendChild(searchBtn);
    } else {
        document.getElementById('search-btn').addEventListener('click', searchData);
    }

    if (countryLink) {
        countryLink.addEventListener('click', function(e) {
            e.preventDefault();
            switchToCountryView();
        });
    }

    if (backButton) {
        backButton.addEventListener('click', switchToWeatherView);
    }
}

// ---------------- AUTH FUNCTIONS ----------------
function checkAuthStatus() {
    const token = localStorage.getItem('socToken');
    const userData = localStorage.getItem('socUser');

    if (token && userData) {
        userToken = token;
        const user = JSON.parse(userData);
        showUserInfo(user);
        showNotification('Welcome back!', 'success');
    } else {
        showLoginButton();
    }
}

// Real Google login
function handleLogin() {
    window.location.href = '/auth/google'; // Redirect to server Google OAuth route
}

function handleLogout() {
    localStorage.removeItem('socToken');
    localStorage.removeItem('socUser');
    userToken = null;
    showLoginButton();
    showNotification('Logged out successfully', 'info');
}

function showUserInfo(user) {
    if (loginBtn) loginBtn.style.display = 'none';
    if (userInfo) {
        userInfo.style.display = 'flex';
        if (userName) userName.textContent = user.name;
        if (userAvatar) userAvatar.src = user.picture;
    }
}

function showLoginButton() {
    if (loginBtn) loginBtn.style.display = 'block';
    if (userInfo) userInfo.style.display = 'none';
}

// ---------------- SEARCH FUNCTION ----------------
async function searchData() {
    const city = cityInput.value.trim();
    if (!city) {
        showError('Please enter a city name');
        return;
    }

    if (!userToken) {
        showError('Please login first to access data');
        showNotification('Click the Login button to continue', 'error');
        return;
    }

    hideAll();
    loading.classList.add('show');

    try {
        const weatherData = await fetchWeatherData(city);
        const countryName = weatherData.location.country;
        const [countryData, covidData] = await Promise.all([
            fetchCountryData(countryName),
            fetchCovidData(countryName)
        ]);

        aggregatedData = {
            timestamp: new Date().toISOString(),
            city: city,
            user: JSON.parse(localStorage.getItem('socUser')),
            weather: weatherData,
            country: countryData,
            covid: covidData,
            aggregatedBy: 'SOC Project Client'
        };

        displayWeather(weatherData);
        currentCountryName = countryName;

        await sendToBackend(aggregatedData);

        loading.classList.remove('show');
        weatherSection.classList.add('show');
        showNotification('Data retrieved successfully!', 'success');

        window.scrollTo({ top: document.querySelector('.weather-section').offsetTop - 20, behavior: 'smooth' });
    } catch (err) {
        loading.classList.remove('show');
        showError('Failed to fetch data: ' + err.message);
        console.error(err);
    }
}

// ---------------- HELPER FUNCTIONS ----------------
function showNotification(message, type = 'success') {
    const existingNotification = document.querySelector('.notification');
    if (existingNotification) existingNotification.remove();

    const notification = document.createElement('div');
    notification.className = `notification`;
    notification.style.cssText = `
        position: fixed;
        top: 80px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 8px;
        color: white;
        z-index: 1001;
        background: ${type === 'success' ? '#2ed573' : type === 'error' ? '#ff4757' : '#2d98da'};
        display: flex;
        align-items: center;
        gap: 10px;
    `;
    notification.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i><span>${message}</span>`;
    document.body.appendChild(notification);

    setTimeout(() => {
        notification.remove();
    }, 5000);
}

function showError(message) {
    if (!error) return;
    error.textContent = message;
    error.classList.add('show');
    setTimeout(() => error.classList.remove('show'), 5000);
}

function hideAll() {
    if (loading) loading.classList.remove('show');
    if (error) error.classList.remove('show');
    if (weatherSection) weatherSection.classList.remove('show');
    if (countrySection) countrySection.classList.remove('show');
}


// API Functions
async function fetchWeatherData(city) {
    try {
        const response = await fetch(
            `https://api.weatherapi.com/v1/forecast.json?key=414d1204f2874b6086192509250812&q=${encodeURIComponent(city)}&days=7&aqi=yes&alerts=yes`
        );
        
        if (!response.ok) {
            throw new Error('City not found. Please try another city.');
        }
        
        return await response.json();
    } catch (error) {
        console.error('Weather API error:', error);
        throw error;
    }
}

async function fetchCountryData(countryName) {
    try {
        const response = await fetch(
            `https://restcountries.com/v3.1/name/${encodeURIComponent(countryName)}`
        );
        
        if (!response.ok) {
            return null;
        }
        
        const data = await response.json();
        return data[0] || null;
        
    } catch (error) {
        console.warn('Country data fetch failed:', error);
        return null;
    }
}

async function fetchCovidData(countryName) {
    try {
        // Clean country name for COVID API
        const cleanCountryName = countryName.replace(/ /g, '%20');
        const response = await fetch(
            `https://disease.sh/v3/covid-19/countries/${cleanCountryName}`
        );
        
        if (!response.ok) {
            // Try with alternative name
            if (countryName === 'United States of America') {
                return fetchCovidData('USA');
            } else if (countryName === 'United Kingdom') {
                return fetchCovidData('UK');
            }
            return { 
                error: 'COVID data not available',
                message: 'No COVID-19 data found for this country'
            };
        }
        
        return await response.json();
        
    } catch (error) {
        console.warn('COVID data fetch failed:', error);
        return {
            error: 'COVID data fetch failed',
            message: 'Could not retrieve COVID-19 statistics'
        };
    }
}

// Display Functions
function displayWeather(data) {
    if (!data || !data.location) return;
    
    const location = data.location;
    const current = data.current;
    const forecast = data.forecast;

    currentLat = location.lat;
    currentLon = location.lon;

    // Update location info
    const locationName = document.getElementById('location-name');
    const countryName = document.getElementById('country-name');
    
    if (locationName) locationName.textContent = `${location.name}, ${location.region || location.country}`;
    if (countryName) countryName.textContent = location.country;
    
    currentCountryName = location.country;

    // Update current weather
    const weatherIcon = document.getElementById('weather-icon');
    const tempValue = document.getElementById('temp-value');
    const tempCondition = document.getElementById('temp-condition');
    
    if (weatherIcon) weatherIcon.src = `https:${current.condition.icon}`;
    if (tempValue) tempValue.textContent = `${Math.round(current.temp_c)}°C`;
    if (tempCondition) tempCondition.textContent = current.condition.text;

    // Update weather details
    updateElement('feels-like', `${Math.round(current.feelslike_c)}°C`);
    updateElement('humidity', `${current.humidity}%`);
    updateElement('wind-speed', `${current.wind_kph} km/h`);
    updateElement('pressure', `${current.pressure_mb} mb`);
    updateElement('visibility', `${current.vis_km} km`);
    updateElement('uv-index', current.uv);
    updateElement('local-time', location.localtime.split(' ')[1]);
    updateElement('region', location.region || 'N/A');
    updateElement('timezone', location.tz_id || 'N/A');
    updateElement('lat-lon', `Lat: ${location.lat}, Lon: ${location.lon}`);
    updateElement('last-updated', current.last_updated);
    updateElement('wind-direction', current.wind_dir || 'N/A');

    // Add COVID data if available
    if (aggregatedData.covid && !aggregatedData.covid.error) {
        displayCovidData(aggregatedData.covid);
    }

    // Clear previous COVID data
    const existingCovid = document.querySelector('.covid-section');
    if (existingCovid) existingCovid.remove();

    // Display forecasts
    displayForecast(forecast.forecastday);
    displayHourlyForecast(forecast.forecastday[0].hour);
    displayWeatherMap(location.lat, location.lon);
    displayAstronomy(forecast.forecastday[0], current);
}

function updateElement(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
}

function displayCovidData(covidData) {
    // Create COVID section
    const astronomyGrid = document.getElementById('astronomy-grid');
    if (!astronomyGrid) return;
    
    const covidHTML = `
        <div class="astronomy-item">
            <h4>🦠 COVID-19 Statistics</h4>
            <div class="astronomy-detail">
                <span class="astronomy-label">Total Cases</span>
                <span class="astronomy-value">${covidData.cases?.toLocaleString() || 'N/A'}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Active Cases</span>
                <span class="astronomy-value">${covidData.active?.toLocaleString() || 'N/A'}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Recovered</span>
                <span class="astronomy-value">${covidData.recovered?.toLocaleString() || 'N/A'}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Deaths</span>
                <span class="astronomy-value">${covidData.deaths?.toLocaleString() || 'N/A'}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Cases Today</span>
                <span class="astronomy-value">${covidData.todayCases?.toLocaleString() || 'N/A'}</span>
            </div>
        </div>
    `;
    
    astronomyGrid.innerHTML += covidHTML;
}

// Your existing display functions with null checks
function displayForecast(forecastDays) {
    const container = document.getElementById('forecast-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    forecastDays.forEach(day => {
        const date = new Date(day.date);
        const dayName = date.toLocaleDateString('en-US', { 
            weekday: 'short', 
            month: 'short', 
            day: 'numeric' 
        });

        const dayCard = `
            <div class="forecast-day">
                <div class="forecast-date">${dayName}</div>
                <img class="forecast-icon" src="https:${day.day.condition.icon}" alt="${day.day.condition.text}">
                <div class="forecast-temp">${Math.round(day.day.maxtemp_c)}° / ${Math.round(day.day.mintemp_c)}°</div>
                <div class="forecast-condition">${day.day.condition.text}</div>
                <div class="forecast-details">
                    <div>💧 ${day.day.daily_chance_of_rain}% rain</div>
                    <div>💨 ${Math.round(day.day.maxwind_kph)} km/h</div>
                </div>
            </div>
        `;
        container.innerHTML += dayCard;
    });
}

function displayHourlyForecast(hours) {
    const container = document.getElementById('hourly-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    // Take first 24 hours or available hours
    const hourlyData = hours.slice(0, 24);
    
    hourlyData.forEach(hour => {
        const time = new Date(hour.time).toLocaleTimeString('en-US', { 
            hour: 'numeric', 
            hour12: true 
        });
        
        const hourCard = `
            <div class="hourly-item">
                <div class="hourly-time">${time}</div>
                <img class="hourly-icon" src="https:${hour.condition.icon}" alt="${hour.condition.text}">
                <div class="hourly-temp">${Math.round(hour.temp_c)}°</div>
                <div style="font-size: 0.8em; color: #888;">💧 ${hour.chance_of_rain}%</div>
            </div>
        `;
        container.innerHTML += hourCard;
    });
}

function displayWeatherMap(lat, lon) {
    const mapContainer = document.getElementById('weather-map');
    if (!mapContainer) return;
    
    updateMapLayer(lat, lon, currentLayer);

    // Add layer button event listeners
    const layerButtons = document.querySelectorAll('.map-layer-btn');
    layerButtons.forEach(btn => {
        btn.addEventListener('click', function() {
            layerButtons.forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            currentLayer = this.dataset.layer;
            updateMapLayer(lat, lon, currentLayer);
        });
    });
}

function updateMapLayer(lat, lon, layer) {
    const mapContainer = document.getElementById('weather-map');
    if (!mapContainer) return;
    
    const zoom = 8;
    const layerCodes = {
        'temp': 'temp_new',
        'clouds': 'clouds_new',
        'precipitation': 'precipitation_new',
        'wind': 'wind_new',
        'pressure': 'pressure_new'
    };
    
    const layerCode = layerCodes[layer] || 'temp_new';

    mapContainer.innerHTML = `
        <iframe
            style="width: 100%; height: 100%; border: none;"
            srcdoc='
                <!DOCTYPE html>
                <html>
                <head>
                    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                    <style>
                        body { margin: 0; padding: 0; }
                        #map { width: 100%; height: 100vh; }
                    </style>
                </head>
                <body>
                    <div id="map"></div>
                    <script>
                        var map = L.map("map").setView([${lat}, ${lon}], ${zoom});
                        
                        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                            attribution: "&copy; OpenStreetMap contributors"
                        }).addTo(map);
                        
                        L.tileLayer("https://tile.openweathermap.org/map/${layerCode}/{z}/{x}/{y}.png?appid=76acdb07e2a20b223de90acb8be03f7f", {
                            opacity: 0.6
                        }).addTo(map);
                        
                        L.marker([${lat}, ${lon}]).addTo(map)
                            .bindPopup("Your Location")
                            .openPopup();
                    </script>
                </body>
                </html>
            '
        ></iframe>
    `;
}

function displayAstronomy(forecastDay, current) {
    const container = document.getElementById('astronomy-grid');
    if (!container) return;
    
    const astro = forecastDay.astro;
    const aqi = current.air_quality || {};

    let html = `
        <div class="astronomy-item">
            <h4>☀️ Sun & Moon</h4>
            <div class="astronomy-detail">
                <span class="astronomy-label">Sunrise</span>
                <span class="astronomy-value">${astro.sunrise}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Sunset</span>
                <span class="astronomy-value">${astro.sunset}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Moonrise</span>
                <span class="astronomy-value">${astro.moonrise}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Moonset</span>
                <span class="astronomy-value">${astro.moonset}</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Moon Phase</span>
                <span class="astronomy-value">${astro.moon_phase}</span>
            </div>
        </div>

        <div class="astronomy-item">
            <h4>🌡️ Temperature Stats</h4>
            <div class="astronomy-detail">
                <span class="astronomy-label">Max Temp</span>
                <span class="astronomy-value">${Math.round(forecastDay.day.maxtemp_c)}°C</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Min Temp</span>
                <span class="astronomy-value">${Math.round(forecastDay.day.mintemp_c)}°C</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Avg Temp</span>
                <span class="astronomy-value">${Math.round(forecastDay.day.avgtemp_c)}°C</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Avg Humidity</span>
                <span class="astronomy-value">${forecastDay.day.avghumidity}%</span>
            </div>
        </div>

        <div class="astronomy-item">
            <h4>🌧️ Precipitation</h4>
            <div class="astronomy-detail">
                <span class="astronomy-label">Total Precipitation</span>
                <span class="astronomy-value">${forecastDay.day.totalprecip_mm} mm</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Chance of Rain</span>
                <span class="astronomy-value">${forecastDay.day.daily_chance_of_rain}%</span>
            </div>
            <div class="astronomy-detail">
                <span class="astronomy-label">Chance of Snow</span>
                <span class="astronomy-value">${forecastDay.day.daily_chance_of_snow}%</span>
            </div>
        </div>
    `;

    if (aqi.pm2_5) {
        html += `
            <div class="astronomy-item">
                <h4>🌫️ Air Quality</h4>
                <div class="astronomy-detail">
                    <span class="astronomy-label">PM2.5</span>
                    <span class="astronomy-value">${Math.round(aqi.pm2_5)} µg/m³</span>
                </div>
                <div class="astronomy-detail">
                    <span class="astronomy-label">PM10</span>
                    <span class="astronomy-value">${Math.round(aqi.pm10)} µg/m³</span>
                </div>
                <div class="astronomy-detail">
                    <span class="astronomy-label">US EPA Index</span>
                    <span class="astronomy-value">${aqi['us-epa-index'] || 'N/A'}</span>
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
}

// Backend Communication
async function sendToBackend(data) {
    try {
        const response = await fetch('http://localhost:3000/api/store', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${userToken}`,
                'X-API-Key': apiKey
            },
            body: JSON.stringify(data)
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to store data');
        }

        const result = await response.json();
        console.log('Data stored successfully:', result);
        
    } catch (error) {
        console.error('Backend storage error:', error);
        // Don't show error notification for demo purposes
    }
}

// Helper Functions
function showNotification(message, type = 'success') {
    // Remove existing notification
    const existingNotification = document.querySelector('.notification');
    if (existingNotification) {
        existingNotification.remove();
    }
    
    // Create new notification
    const notification = document.createElement('div');
    notification.className = `notification`;
    notification.style.cssText = `
        position: fixed;
        top: 80px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 8px;
        color: white;
        z-index: 1001;
        animation: slideIn 0.3s ease;
        background: ${type === 'success' ? '#2ed573' : type === 'error' ? '#ff4757' : '#2d98da'};
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        display: flex;
        align-items: center;
        gap: 10px;
    `;
    
    notification.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i>
        <span>${message}</span>
    `;
    
    document.body.appendChild(notification);
    
    // Add CSS animation
    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from {
                transform: translateX(100%);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }
    `;
    document.head.appendChild(style);
    
    // Auto-remove after 5 seconds
    setTimeout(() => {
        notification.style.opacity = '0';
        notification.style.transform = 'translateX(100%)';
        notification.style.transition = 'all 0.3s ease';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 300);
    }, 5000);
}

function showError(message) {
    if (!error) return;
    
    error.textContent = message;
    error.classList.add('show');
    setTimeout(() => {
        error.classList.remove('show');
    }, 5000);
}

function hideAll() {
    if (loading) loading.classList.remove('show');
    if (error) error.classList.remove('show');
    if (weatherSection) weatherSection.classList.remove('show');
    if (countrySection) countrySection.classList.remove('show');
}

// View switching functions
function switchToCountryView() {
    if (currentCountryName) {
        document.body.classList.add('country-view');
        if (weatherSection) weatherSection.style.display = 'none';
        if (countrySection) {
            countrySection.style.display = 'block';
            countrySection.classList.add('show');
        }
        
        if (weatherVideo) weatherVideo.style.display = 'none';
        if (countryVideo) countryVideo.style.display = 'block';
        
        showCountryDetails(currentCountryName);
    }
}

function switchToWeatherView() {
    document.body.classList.remove('country-view');
    if (weatherSection) {
        weatherSection.style.display = 'block';
        weatherSection.classList.add('show');
    }
    if (countrySection) {
        countrySection.style.display = 'none';
        countrySection.classList.remove('show');
    }
    
    if (weatherVideo) weatherVideo.style.display = 'block';
    if (countryVideo) countryVideo.style.display = 'none';
}

// Country functions
async function showCountryDetails(countryName) {
    try {
        const countryData = await fetchCountryData(countryName);
        if (countryData) {
            displayCountryInfo(countryData);
        } else {
            showError('Could not load country details');
        }
    } catch (err) {
        console.error('Country details error:', err);
        showError('Could not load country details');
    }
}

function displayCountryInfo(country) {
    const countryFullName = document.getElementById('country-full-name');
    const countryFlag = document.getElementById('country-flag');
    const infoGrid = document.getElementById('country-info-grid');
    
    if (!countryFullName || !countryFlag || !infoGrid) return;
    
    countryFullName.textContent = country.name.common;
    countryFlag.innerHTML = `<img src="${country.flags.png}" alt="${country.name.common} flag">`;

    let infoHTML = `
        <div class="country-info-item">
            <p>Capital</p>
            <span>${country.capital ? country.capital[0] : 'N/A'}</span>
        </div>
        <div class="country-info-item">
            <p>Population</p>
            <span>${country.population.toLocaleString()}</span>
        </div>
        <div class="country-info-item">
            <p>Region</p>
            <span>${country.region || 'N/A'}</span>
        </div>
        <div class="country-info-item">
            <p>Subregion</p>
            <span>${country.subregion || 'N/A'}</span>
        </div>
        <div class="country-info-item">
            <p>Languages</p>
            <span>${country.languages ? Object.values(country.languages).join(', ') : 'N/A'}</span>
        </div>
        <div class="country-info-item">
            <p>Currencies</p>
            <span>${country.currencies ? Object.values(country.currencies).map(c => `${c.name} (${c.symbol || ''})`).join(', ') : 'N/A'}</span>
        </div>
    `;

    // Add COVID data if available
    if (aggregatedData.covid && !aggregatedData.covid.error) {
        infoHTML += `
            <div class="country-info-item">
                <p>COVID-19 Cases</p>
                <span>${aggregatedData.covid.cases?.toLocaleString() || 'N/A'}</span>
            </div>
            <div class="country-info-item">
                <p>COVID-19 Deaths</p>
                <span>${aggregatedData.covid.deaths?.toLocaleString() || 'N/A'}</span>
            </div>
            <div class="country-info-item">
                <p>COVID-19 Recovered</p>
                <span>${aggregatedData.covid.recovered?.toLocaleString() || 'N/A'}</span>
            </div>
        `;
    }

    infoGrid.innerHTML = infoHTML;

    // Country map
    const countryMap = document.getElementById('country-map');
    if (countryMap && country.latlng && country.latlng.length === 2) {
        countryMap.innerHTML = `
            <iframe 
                loading="lazy" 
                allowfullscreen 
                style="width: 100%; height: 400px; border: none;"
                src="https://www.openstreetmap.org/export/embed.html?bbox=${country.latlng[1] - 5},${country.latlng[0] - 5},${country.latlng[1] + 5},${country.latlng[0] + 5}&layer=mapnik&marker=${country.latlng[0]},${country.latlng[1]}">
            </iframe>
        `;
    }
}