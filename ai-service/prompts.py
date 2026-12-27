"""Descriptions CLIP compares a photo with. Used by the app and by research/evaluate.py."""

# One description per category.
SINGLE = {
    "pothole": "a photo of a pothole on a road",
    "garbage": "a photo of a pile of garbage or overflowing trash bins on a street",
    "damaged_road": "a photo of a cracked, broken, or damaged asphalt road surface",
    "streetlight": "a photo of a broken or damaged street light pole or lamp",
    "drainage": "a photo of an overflowing drain, sewer, or waterlogged street gutter",
    "other": "a photo of a person, animal, indoor room or unrelated object",
}

# Six per category. Written before looking at any results.
DESCRIPTIONS = {
    "pothole": [
        "a photo of a pothole on a road",
        "a photo of a deep hole in the asphalt",
        "a photo of a pothole filled with rain water",
        "a photo of a road full of potholes",
        "a close-up photo of a pothole with broken edges",
        "a photo of vehicles driving around a pothole",
    ],
    "garbage": [
        "a photo of a pile of garbage on a street",
        "a photo of an overflowing trash bin",
        "a photo of litter scattered on the ground",
        "a photo of garbage bags dumped by the roadside",
        "a photo of old furniture and waste dumped illegally",
        "a photo of plastic waste and rubbish on a pavement",
    ],
    "damaged_road": [
        "a photo of a cracked road surface",
        "a photo of long cracks in asphalt",
        "a photo of a broken or cracked footpath",
        "a photo of damaged paving slabs on a sidewalk",
        "a photo of a crumbling road edge",
        "a photo of a worn and uneven concrete pavement",
    ],
    "streetlight": [
        "a photo of a broken street light",
        "a photo of a damaged lamp post",
        "a photo of a street light that is not working at night",
        "a photo of a leaning or fallen street light pole",
        "a photo of a street lamp with a hanging or missing cover",
        "a photo of a dark street with a flickering street lamp",
    ],
    "drainage": [
        "a photo of an overflowing drain",
        "a photo of a drain blocked with leaves and dirt",
        "a photo of a flooded street",
        "a photo of dirty water leaking onto a road",
        "a photo of a missing or broken manhole cover",
        "a photo of an open drain or sewer beside a road",
    ],
    "other": [
        "a photo of a clean street with nothing wrong",
        "a photo of a person",
        "a photo of an animal",
        "a photo of an indoor room",
        "a photo of parked vehicles or buildings",
        "a photo of trees, grass or a park",
    ],
}

PROBE_PENALTY = 1e-4  # best of four values on the dev photos; used only in research
