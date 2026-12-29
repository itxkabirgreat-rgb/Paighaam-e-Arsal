const models = {
  "mesh": {
    "names": {
      "A": "Sender",
      "B": "Relay B",
      "C": "Relay C",
      "D": "Receiver"
    },
    "switches": [
      "Relay B",
      "Relay C"
    ],
    "defaults": "11",
    "links": [
      [
        "A",
        "B",
        2,
        0
      ],
      [
        "B",
        "D",
        3,
        0
      ],
      [
        "A",
        "C",
        4,
        1
      ],
      [
        "C",
        "D",
        4,
        1
      ]
    ],
    "target": "D",
    "states": {
      "00": {
        "path": [],
        "delay": null,
        "visited": [
          "A"
        ]
      },
      "01": {
        "path": [
          "A",
          "C",
          "D"
        ],
        "delay": 8,
        "visited": [
          "A",
          "C",
          "D"
        ]
      },
      "10": {
        "path": [
          "A",
          "B",
          "D"
        ],
        "delay": 5,
        "visited": [
          "A",
          "B",
          "D"
        ]
      },
      "11": {
        "path": [
          "A",
          "B",
          "D"
        ],
        "delay": 5,
        "visited": [
          "A",
          "B",
          "C",
          "D"
        ]
      }
    }
  },
  "hybrid": {
    "names": {
      "A": "Laptop",
      "B": "Relay phone",
      "C": "Receiver"
    },
    "switches": [
      "Direct Wi-Fi",
      "Bluetooth",
      "Relay Wi-Fi"
    ],
    "defaults": "011",
    "links": [
      [
        "A",
        "C",
        3,
        0
      ],
      [
        "A",
        "B",
        9,
        1
      ],
      [
        "B",
        "C",
        4,
        2
      ]
    ],
    "target": "C",
    "states": {
      "000": {
        "path": [],
        "delay": null,
        "visited": [
          "A"
        ]
      },
      "001": {
        "path": [],
        "delay": null,
        "visited": [
          "A"
        ]
      },
      "010": {
        "path": [],
        "delay": null,
        "visited": [
          "A",
          "B"
        ]
      },
      "011": {
        "path": [
          "A",
          "B",
          "C"
        ],
        "delay": 13,
        "visited": [
          "A",
          "B",
          "C"
        ]
      },
      "100": {
        "path": [
          "A",
          "C"
        ],
        "delay": 3,
        "visited": [
          "A",
          "C"
        ]
      },
      "101": {
        "path": [
          "A",
          "C"
        ],
        "delay": 3,
        "visited": [
          "A",
          "C"
        ]
      },
      "110": {
        "path": [
          "A",
          "C"
        ],
        "delay": 3,
        "visited": [
          "A",
          "C"
        ]
      },
      "111": {
        "path": [
          "A",
          "C"
        ],
        "delay": 3,
        "visited": [
          "A",
          "C"
        ]
      }
    }
  }
};
