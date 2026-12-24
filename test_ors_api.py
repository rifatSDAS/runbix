#!/usr/bin/env python3
"""
Test script to verify OpenRouteService API connectivity
"""

import os
import sys
import requests
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

API_KEY = os.getenv('OPENROUTE_API_KEY')

print("=" * 60)
print("OpenRouteService API Test")
print("=" * 60)

if not API_KEY or not API_KEY.strip():
    print("❌ ERROR: OPENROUTE_API_KEY not found in .env file")
    print("\nPlease add your API key to .env file:")
    print("OPENROUTE_API_KEY=your_key_here")
    print("\nGet a free API key at: https://openrouteservice.org/dev/#/signup")
    sys.exit(1)

print(f"✓ API Key found (length: {len(API_KEY)})")
print(f"✓ Key starts with: {API_KEY[:20]}...")

# Test the API with a simple route request
print("\nTesting API connection...")
print("-" * 60)

url = "https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson"

payload = {
    "coordinates": [
        [-74.0060, 40.7128],  # New York (lon, lat)
        [-73.9776, 40.7614]   # Central Park
    ],
    "elevation": True,
    "instructions": True
}

headers = {
    "Authorization": API_KEY,
    "Content-Type": "application/json",
    "Accept": "application/json, application/geo+json"
}

try:
    print(f"POST {url}")
    response = requests.post(url, json=payload, headers=headers, timeout=30)
    
    print(f"Status Code: {response.status_code}")
    
    if response.status_code == 200:
        data = response.json()
        
        # Extract route information
        feature = data['features'][0]
        props = feature['properties']
        segments = props['segments'][0]
        coords = feature['geometry']['coordinates']
        
        print("\n✅ SUCCESS! API is working correctly")
        print("=" * 60)
        print(f"Distance: {props['summary']['distance'] / 1000:.2f} km")
        print(f"Duration: {props['summary']['duration'] / 60:.1f} minutes")
        print(f"Elevation Gain: {segments.get('ascent', 0):.0f} m")
        print(f"Elevation Loss: {segments.get('descent', 0):.0f} m")
        print(f"Number of coordinates: {len(coords)}")
        
        # Check if elevation data is present
        has_elevation = any(len(coord) > 2 and coord[2] for coord in coords[:5])
        print(f"Elevation data in coordinates: {'✓ YES' if has_elevation else '✗ NO'}")
        
        if has_elevation:
            sample_coords = coords[:3]
            print("\nSample coordinates with elevation:")
            for i, coord in enumerate(sample_coords):
                if len(coord) > 2:
                    print(f"  Point {i+1}: lon={coord[0]:.4f}, lat={coord[1]:.4f}, elev={coord[2]:.1f}m")
        
    elif response.status_code == 401:
        print("\n❌ AUTHENTICATION ERROR (401)")
        print("Your API key is invalid or expired")
        print("\nPlease check:")
        print("1. API key is correct in .env file")
        print("2. API key is active (may take a few minutes after creation)")
        print("3. Get a new key at: https://openrouteservice.org/dev/#/signup")
        
    elif response.status_code == 403:
        print("\n❌ FORBIDDEN (403)")
        print("API key doesn't have permission for this endpoint")
        
    elif response.status_code == 429:
        print("\n❌ RATE LIMIT EXCEEDED (429)")
        print("You've exceeded the daily limit of 2000 requests")
        
    else:
        print(f"\n❌ ERROR: Unexpected status code")
        print(f"Response: {response.text[:500]}")
        
except requests.exceptions.Timeout:
    print("\n❌ TIMEOUT ERROR")
    print("Request took too long. Check your internet connection.")
    
except requests.exceptions.ConnectionError:
    print("\n❌ CONNECTION ERROR")
    print("Could not connect to OpenRouteService API")
    print("Check your internet connection")
    
except Exception as e:
    print(f"\n❌ ERROR: {str(e)}")
    import traceback
    traceback.print_exc()

print("\n" + "=" * 60)
