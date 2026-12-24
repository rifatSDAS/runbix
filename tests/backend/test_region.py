import pytest

from utils.geo_utils import identify_region


@pytest.mark.parametrize("lat,zone", [
    (0, "Equatorial"),
    (23.5, "Equatorial"), (-23.5, "Equatorial"),
    (23.51, "Mid-Latitude"), (-23.51, "Mid-Latitude"),
    (66.5, "Mid-Latitude"), (-66.5, "Mid-Latitude"),
    (66.51, "Polar"), (-66.51, "Polar"),
    (90, "Polar"), (-90, "Polar"),
    (45, "Mid-Latitude"), (-40, "Mid-Latitude"),  # old code put these in Equatorial
])
def test_zone_boundaries(lat, zone):
    assert identify_region(lat)["name"] == zone


@pytest.mark.parametrize("lat", [0, 10, 23.5, 23.6, 50, 66.5, 66.6, 89])
def test_hemispheres_symmetric(lat):
    assert identify_region(lat) == identify_region(-lat)


def test_zone_names_are_standard_data_keys(standard_data):
    for lat in (0, 40, 80):
        assert identify_region(lat)["name"] in standard_data
