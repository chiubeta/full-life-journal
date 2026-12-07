/* 日誌設定；本次修補直接維護此檔，含份量說明 */
window.FLJ_JOURNALS = {
 "_note": "照紙本 REV0725 整理。2026-12-05 定案：每餐份數只是「建議」，App 上當提醒顯示；學員實際填的是每餐吃了什麼（文字），再以整天為單位填各類別總共吃了幾份（tally）。min/max＝建議份數；min 為 0＝可有可無；opt=true＝那一餐可吃可不吃；group=either＝二選一。",
 "common": {
  "sleep": true,
  "water": {
   "cups": 8,
   "ml": 240
  },
  "supplement": "其他健康管理營養素（自由填寫）",
  "mood": "身心對話：今天我覺得",
  "meal_record": "每一餐填「吃了什麼」（例：生菜、雞胸肉、味噌湯），打字時自動記時間",
  "tally": [
   {
    "k": "veg",
    "label": "蔬菜",
    "example": "一份蔬菜＝煮熟半碗"
   },
   {
    "k": "fruit",
    "label": "水果"
   },
   {
    "k": "protein",
    "label": "蛋白質"
   },
   {
    "k": "shake",
    "label": "蛋白質飲品"
   },
   {
    "k": "psnack",
    "label": "蛋白質類點心"
   },
   {
    "k": "fat",
    "label": "好脂肪",
    "example": "例如橄欖油、無調味堅果；份量依教練指導"
   },
   {
    "k": "carb",
    "label": "低升糖碳水化合物",
    "example": "例如地瓜、糙米；份量依教練指導"
   },
   {
    "k": "grain",
    "label": "全穀類"
   }
  ],
  "exercise": {
   "types": [
    {
     "k": "cardio",
     "label": "心肺運動"
    },
    {
     "k": "strength",
     "label": "肌力訓練"
    }
   ],
   "fields": [
    "項目",
    "分鐘",
    "時間"
   ],
   "after": "運動後30分鐘內，食用1份蛋白質飲品",
   "note": "每週都能記（2026-12-05 定）"
  }
 },
 "journals": [
  {
   "id": "detox",
   "name": "體內環保",
   "color": "#d6e5dd",
   "weeks": [
    0
   ],
   "extras": [
    {
     "k": "lemon",
     "label": "1杯溫水加半顆檸檬"
    }
   ],
   "meals": [
    {
     "k": "breakfast",
     "name": "早餐",
     "items": [
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 3,
       "max": 3
      }
     ]
    },
    {
     "k": "am_snack",
     "name": "早點",
     "items": [
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      }
     ]
    },
    {
     "k": "lunch",
     "name": "午餐",
     "items": [
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 3,
       "max": 3
      }
     ]
    },
    {
     "k": "pm_snack",
     "name": "午點",
     "items": [
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 2
      }
     ]
    },
    {
     "k": "dinner",
     "name": "晚餐",
     "items": [
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 3,
       "max": 3
      }
     ]
    },
    {
     "k": "night",
     "name": "晚點",
     "opt": true,
     "items": [
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      }
     ]
    }
   ]
  },
  {
   "id": "burn",
   "name": "密集燃脂",
   "color": "#e8e6e1",
   "weeks": [
    1,
    2
   ],
   "meals": [
    {
     "k": "breakfast",
     "name": "早餐",
     "items": [
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 4
      }
     ]
    },
    {
     "k": "am_snack",
     "name": "早點",
     "items": [
      {
       "k": "shake",
       "label": "蛋白質飲品",
       "min": 0,
       "max": 1,
       "hint": "建議補充"
      },
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      }
     ]
    },
    {
     "k": "lunch",
     "name": "午餐",
     "items": [
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 4
      }
     ]
    },
    {
     "k": "pm_snack",
     "name": "午點",
     "items": [
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      },
      {
       "k": "psnack",
       "label": "蛋白質類點心",
       "min": 1,
       "max": 1
      }
     ]
    },
    {
     "k": "dinner",
     "name": "晚餐",
     "items": [
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 2
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 3,
       "max": 4
      }
     ]
    },
    {
     "k": "night",
     "name": "晚點",
     "items": [
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      }
     ],
     "opt": true
    }
   ]
  },
  {
   "id": "sprint",
   "name": "短期加速衝刺",
   "color": "#b3d8ee",
   "weeks": [
    3,
    4,
    5,
    6
   ],
   "meals": [
    {
     "k": "breakfast",
     "name": "早餐",
     "items": [
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 0,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 2
      }
     ]
    },
    {
     "k": "am_snack",
     "name": "早點",
     "items": [
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      },
      {
       "k": "shake",
       "label": "蛋白質飲品",
       "min": 1,
       "max": 1
      }
     ]
    },
    {
     "k": "lunch",
     "name": "午餐",
     "items": [
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 3
      }
     ]
    },
    {
     "k": "pm_snack",
     "name": "午點",
     "items": [
      {
       "k": "fruit",
       "label": "水果",
       "min": 0,
       "max": 1
      },
      {
       "k": "psnack",
       "label": "蛋白質類點心",
       "min": 1,
       "max": 2,
       "group": "either"
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1,
       "group": "either"
      }
     ]
    },
    {
     "k": "dinner",
     "name": "晚餐",
     "items": [
      {
       "k": "carb",
       "label": "低升糖碳水化合物",
       "min": 1,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 2
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 3
      }
     ]
    },
    {
     "k": "night",
     "name": "晚點",
     "opt": true,
     "items": [
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      }
     ]
    }
   ]
  },
  {
   "id": "steady",
   "name": "短期均速漸進",
   "color": "#dbb9e8",
   "weeks": [
    7,
    8,
    9,
    10,
    11,
    12
   ],
   "meals": [
    {
     "k": "breakfast",
     "name": "早餐",
     "items": [
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 0,
       "max": 1
      },
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 2
      }
     ]
    },
    {
     "k": "am_snack",
     "name": "早點",
     "items": [
      {
       "k": "psnack",
       "label": "蛋白質點心",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      }
     ]
    },
    {
     "k": "lunch",
     "name": "午餐",
     "items": [
      {
       "k": "grain",
       "label": "全穀類",
       "min": 1,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 2
      }
     ]
    },
    {
     "k": "pm_snack",
     "name": "午點",
     "items": [
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      },
      {
       "k": "psnack",
       "label": "蛋白質類點心",
       "min": 1,
       "max": 1
      },
      {
       "k": "fruit",
       "label": "水果",
       "min": 1,
       "max": 1
      }
     ]
    },
    {
     "k": "dinner",
     "name": "晚餐",
     "items": [
      {
       "k": "carb",
       "label": "低升糖碳水化合物",
       "min": 1,
       "max": 1
      },
      {
       "k": "protein",
       "label": "蛋白質",
       "min": 1,
       "max": 1
      },
      {
       "k": "fat",
       "label": "好脂肪",
       "min": 1,
       "max": 1
      },
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 2,
       "max": 3
      }
     ]
    },
    {
     "k": "night",
     "name": "晚點",
     "items": [
      {
       "k": "veg",
       "label": "蔬菜",
       "min": 1,
       "max": 1
      }
     ],
     "opt": true
    }
   ]
  }
 ]
};
