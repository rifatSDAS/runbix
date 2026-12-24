# OpenRouteService Valid Parameters Reference

## Valid `avoid_features` by Profile

According to ORS API documentation, different profiles support different avoid_features:

### Foot Profiles
- **foot-walking**: `steps`, `ferries`, `fords`, `hills`
- **foot-hiking**: `ferries`, `fords`, `steps`

### Cycling Profiles  
- **cycling-regular**: `ferries`, `steps`, `fords`
- **cycling-road**: `ferries`, `steps`, `fords`
- **cycling-mountain**: `ferries`, `steps`, `fords`
- **cycling-electric**: `ferries`, `steps`, `fords`

### Driving Profiles
- **driving-car**: `highways`, `tollways`, `ferries`, `fords`, `steps`
- **driving-hgv**: `highways`, `tollways`, `ferries`, `fords`

### Wheelchair Profile
- **wheelchair**: `ferries`, `steps`, `kerbs`

## Important Notes

1. **highways** is ONLY valid for driving profiles (driving-car, driving-hgv)
2. Using invalid avoid_features will result in 400 Bad Request error
3. Always check the profile before adding avoid_features
4. Empty avoid_features array should not be sent (omit the options entirely)

## RunBiX Configuration

Our current configuration uses:
- **road_running** (foot-walking): avoids `steps`
- **trail_running** (foot-hiking): no avoidance
- **road_biking** (cycling-road): avoids `steps`
- **mountain_biking** (cycling-mountain): no avoidance
- **gravel_biking** (cycling-regular): no avoidance

## Common Mistakes to Avoid

❌ Don't use `highways` with foot or cycling profiles
❌ Don't use `unpaved` or `path` as avoid_features (these are surface types, not avoid features)
❌ Don't send empty avoid_features arrays

✅ Do check ORS documentation for valid features per profile
✅ Do test with small routes first
✅ Do use the test_ors_api.py script to validate configuration
