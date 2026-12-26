# AI-Driven Integrated Business Planning (IBP) Platform
**Client:** UBE Chemicals (Asia) PCL  
**Theme:** "One Platform, One Data, One Plan"  
**Topic:** Capstone 2026 - Topic 45 | **Team:** CALTLAPSE

---

## ภาพรวมระบบ (System Overview)

แพลตฟอร์มต้นแบบ (PoC) สำหรับวางแผนโรงงานยางสังเคราะห์ แทนการที่ Sales, Supply Chain, Production, Procurement และ Finance ต่างคนต่างวางแผนใน Excel ของตัวเอง ทุกหน้าใช้ข้อมูลชุดเดียวกัน แผนผลิตปัจจุบันแผนเดียวกัน และ scenario เดียวกัน

1. **ข้อมูล:** สินค้า สต็อก lot ที่รอ QC order และ forecast รายเดือน จากไฟล์ของลูกค้า ไฟล์ CSV หรือฐานข้อมูล
2. **พยากรณ์:** ความต้องการราย product group, ราคา butadiene (วัตถุดิบหลัก) และราคาขาย พร้อมช่วงที่น่าจะเป็น
3. **แผนผลิต:** ตัวจัดตาราง (CP-SAT) หาแผนที่ส่ง order ทันที่สุดภายใต้กฎของโรงงาน แล้วผู้วางแผนแก้ต่อบน Gantt ได้ โดยเห็นผลกระทบระหว่างที่แก้
4. **What-if:** เทียบ "ทำตามแผนเดิม" กับ "วางแผนใหม่" เมื่อโรงงานหยุด butadiene มาช้า ลูกค้าเลื่อนหรือเพิ่ม order QC ช้าลง เรือช้าลง หรือความต้องการกับราคาเปลี่ยน

> โรงงานไม่มี overtime (OT) ระบบจึงไม่มีตัวเลือกหรือกำลังการผลิตส่วนนี้

### หน้าเว็บ (Pages)

| เมนู | หน้า | ใช้ทำอะไร |
| :--- | :--- | :--- |
| Decide | **Executive cockpit** `/` | สถานะของแผนปัจจุบัน สิ่งที่อาจทำให้แผนเสีย และเรื่องที่ต้องตัดสินใจ ปุ่ม **Present** ใช้นำเสนอในห้องประชุม ปุ่ม **Board brief** พิมพ์หรือเก็บเป็น PDF |
| | **Scenario studio** `/scenarios` | เปลี่ยนเงื่อนไขทีละข้อหรือหลายข้อพร้อมกัน เห็นผลต่อแผนปัจจุบันทันที แล้วกด **Make a new plan** เพื่อดูว่าวางแผนใหม่ช่วยได้เท่าไร |
| | **Decision map** `/decision-map` | แต่ละส่วนของแผนขึ้นต่อกันอย่างไร การเปลี่ยนหนึ่งจุดส่งผลไปถึงไหน และปัจจัยไหนกระทบแผนมากที่สุด |
| Plan | **Orders and stock** `/orders` | order ไหนส่งได้จากสต็อกหรือ lot ที่รอ QC อะไรยังต้องผลิต และต้องเสร็จเมื่อไร |
| | **Production plan** `/optimize` | สร้างแผน แก้บน Gantt ดู order สต็อก ผลผลิต และกฎโรงงาน แล้วบันทึกเป็นแผนปัจจุบัน |
| | **Logistics globe** `/logistics` | order อยู่ที่ไหนในแต่ละวัน และเกิดอะไรขึ้นเมื่อเรือ วัตถุดิบ หรือ order มาไม่ตรงเวลา |
| Forecast | **Demand** `/forecast` | ความต้องการรายเดือนจากโมเดล เทียบกับ order และ forecast ที่แผนใช้ พร้อมความแม่นยำของโมเดล |
| | **Prices** `/prices` | ราคา butadiene ราคาขาย และส่วนต่างต่อตัน ในกรณีราคาต่ำ กลาง และสูง |
| Data | **Planning data** `/planning-data` | ดูและแก้สินค้า order และ forecast, import ไฟล์ของลูกค้าหรือ CSV |

`/simulator` คือหน้า What-if เดิมที่ใช้ตัวเลขสมมติ ยังเปิดได้แต่ไม่อยู่ในเมนูแล้ว

### เริ่มใช้ครั้งแรก

1. เปิด **Planning data** ดูว่ามีสินค้า สต็อก order และ forecast ครบ
2. เปิด **Production plan** กด **Make the plan** แล้วกด **Save plan** โดยเลือก *Make it the current plan*
3. หน้าอื่นจะใช้แผนนี้ ตัวเลขคำนวณใหม่จากสต็อกและ order ล่าสุดทุกครั้งที่เปิด

**แก้แผนบน Gantt:** ลากขอบ campaign เพื่อยืดหรือหด, ลากทั้งแท่งเพื่อย้ายที่, คลิกเพื่อเปลี่ยน grade เพิ่ม หรือลบ (มีปุ่มลัดบนคีย์บอร์ด, undo และ redo) ระหว่างแก้ ระบบบอกว่าส่งทันกี่ order และผิดกฎข้อไหน พร้อมวางช่วงล้าง reactor ให้เอง

---

## การรันระบบ (Quickstart)

### วิธีที่ 1: Standalone (ไม่ต้องใช้ฐานข้อมูลหรือ Docker)

**Backend (port 8080)** ใช้ Python 3.12
```powershell
cd Backend
pip install -r requirements.txt
python main.py
```

**Frontend (port 3000)** ใช้ Node 22
```powershell
cd Frontend
npm install
npm run dev
```

เปิด **`http://localhost:3000`** (API docs: `http://localhost:8080/docs`) ต้องเปิด backend ไว้ด้วย เพราะกฎการวางแผนอยู่ที่ backend ที่เดียว

ในโหมดนี้ข้อมูลวางแผนอยู่ใน memory และอ่านใหม่ทุกครั้งที่ start:

- **มีไฟล์ของลูกค้าใน `DemandModel/`:** ใช้ข้อมูลจริง
- **ไม่มีไฟล์:** ใช้ข้อมูลสมมติจาก [Backend/sample_data](Backend/sample_data/README.md) ตั้ง `IBP_SAMPLE_DATA=1` เพื่อบังคับใช้ข้อมูลสมมติได้
- แผนที่บันทึกเก็บใน `Backend/.local-store/` จึงไม่หายเมื่อ restart

| ไฟล์ใน `DemandModel/` | ใช้ทำอะไร |
| :--- | :--- |
| `Master_Product_TSL.xlsx` และ `SQL_IBP.xlsx` | สินค้า สต็อก lot ที่รอ QC และ order (ต้องมีทั้งสองไฟล์) |
| `Product Status*.xlsx` | Sale forecast รายเดือน |
| ไฟล์ billing (`.csv` หรือ `*billing*.xlsx`) | พยากรณ์ความต้องการและราคาขาย, เส้นทางขนส่ง |
| `*price_history*.xlsx` หรือ `.csv` | พยากรณ์ราคา butadiene |

> `DemandModel/` และ `Constraint/` เป็นข้อมูลจริงของลูกค้าและถูก gitignore ไว้ ห้าม commit และห้ามใส่ชื่อลูกค้า ราคา หรือปริมาณจริงในโค้ด เทสต์ หรือเอกสาร

พยากรณ์เทรนใน background ตอนเปิดครั้งแรก ใช้เวลาหลายนาที หน้าอื่นใช้งานได้ระหว่างนั้น ผลเก็บใน `Backend/.forecast-cache/` และเทรนใหม่เมื่อไฟล์เปลี่ยน ถ้าไม่มีไฟล์ที่ต้องใช้ หน้าพยากรณ์จะบอกว่าขาดอะไร ส่วนอื่นยังทำงานปกติ

### วิธีที่ 2: Docker Compose (มี MS SQL Server)

1. สร้าง `.env` จากตัวอย่างแล้วตั้งรหัสผ่านของตัวเอง (`.env` ถูก gitignore ห้าม commit)
   ```bash
   cp .env.example .env
   ```
2. (ถ้ามี) วางไฟล์ของลูกค้าใน `DemandModel/` ระบบ mount แบบอ่านอย่างเดียว ไม่ฝังลงใน image
3. รันทุก service (ครั้งแรกนาน เพราะต้องดาวน์โหลด image)
   ```bash
   docker compose up -d --build
   ```
4. ฐานข้อมูลใหม่ยังไม่มีสินค้า ให้โหลดที่หน้า **Planning data** ส่วน *Client files* (กด **Check files** แล้ว **Import**) ถ้าไม่มีไฟล์ของลูกค้า ใช้สินค้าสมมติแทนได้
   ```bash
   docker compose exec backend python -m planning_data.seed --source mock
   ```
   สคริปต์นี้เพิ่มเฉพาะสินค้าที่ยังไม่มี ไม่ทับค่าที่ผู้วางแผนแก้ไว้ (`--dry-run` ดูจำนวนก่อน, `--source codespec` ใช้รายการสินค้าของทีมใน `DemandModel/product_codespec_effective.csv`)

| Service | ที่อยู่ | หมายเหตุ |
| :--- | :--- | :--- |
| Frontend | `http://localhost:3000` | |
| Backend | `http://localhost:8080` | เปลี่ยน port ด้วย `BACKEND_PORT` |
| MS SQL Server 2022 | `127.0.0.1:1433`, `IBP_DB` | เปิดเฉพาะเครื่องนี้ backend ใช้ login `ibp_app` ที่อ่านและเขียนได้เฉพาะ `IBP_DB` |

`db-init` รันสคริปต์ใน `init-db/` ทุกครั้งที่ `docker compose up` สคริปต์รันซ้ำได้ ฐานข้อมูลเดิมจึงได้ตารางใหม่โดยข้อมูลไม่หาย ถ้าฐานข้อมูลล่ม API ตอบ 503 ไม่แอบเก็บข้อมูลไว้ใน memory

> ถ้าจะเปิดจากเครื่องอื่น ให้ตั้ง `NEXT_PUBLIC_API_URL` เป็นที่อยู่ของ server แล้ว build ใหม่ เพราะค่านี้ฝังอยู่ใน frontend ตอน build

### ตัวแปรที่ตั้งได้ (Environment)

| ตัวแปร | ความหมาย |
| :--- | :--- |
| `PORT` | port ของ backend (ปกติ 8080) |
| `DATABASE_URL` หรือ `MSSQL_HOST`, `MSSQL_PORT`, `MSSQL_USER`, `MSSQL_PASSWORD`, `MSSQL_DB` | ฐานข้อมูล ถ้าไม่ตั้งจะใช้ memory |
| `NEXT_PUBLIC_API_URL` | ที่อยู่ backend ที่เบราว์เซอร์เรียก |
| `DEMAND_DATA_DIR` | โฟลเดอร์ไฟล์ของลูกค้า (ปกติ `DemandModel/`) |
| `DEMAND_DATA_PATH`, `BD_PRICE_PATH` | ระบุไฟล์ billing หรือไฟล์ราคา butadiene ตรงๆ |
| `IBP_SAMPLE_DATA=1` | ใช้ข้อมูลสมมติแม้มีไฟล์ของลูกค้า |
| `IBP_LOCAL_STORE` | โฟลเดอร์เก็บแผนตอนไม่มีฐานข้อมูล (ค่าว่าง = เก็บใน memory) |
| `FORECAST_CACHE_PATH`, `IBP_SKIP_TRAIN=1` | ที่เก็บ cache ของพยากรณ์, ข้ามการเทรนตอน start |

---

## โครงสร้างโปรเจกต์ (Directory Layout)

```
IBP_Platform/
├── docker-compose.yml, .env.example    # MS SQL, db-init, backend, frontend
├── .github/workflows/ci.yml            # ทุก PR: lint, type check, tests, build, docker build
├── init-db/                            # 01 Scenarios, 02 login ของ backend, 03 ตารางวางแผนและแผนที่บันทึก
├── docs/                               # optimizer-reactor.md (กฎ reactor), model-comparison.md (โมเดลพยากรณ์)
├── Backend/                            # FastAPI service เดียว
│   ├── main.py                         # สร้าง app และรวม router
│   ├── api/                            # endpoint แยกไฟล์ตามกลุ่ม
│   ├── planning_data/                  # store (DB หรือ memory), CSV, ไฟล์ของลูกค้า, แผนที่บันทึก, เส้นทางขนส่ง
│   ├── optimization/
│   │   ├── plant_config.yaml           # กฎโรงงานทั้งหมดอยู่ที่นี่ที่เดียว
│   │   ├── engine.py                   # solver (CP-SAT) ระดับ product group รายวัน
│   │   ├── planning.py, allocation.py  # แบ่งผลผลิตลงสินค้า: order, สต็อกขั้นต่ำ, forecast
│   │   ├── manual.py                   # ประเมินแผนที่แก้ด้วยมือด้วยกฎชุดเดียวกัน
│   │   ├── changes.py                  # เงื่อนไข what-if
│   │   └── coverage.py                 # order ไหนมีของแล้ว
│   ├── forecasting/                    # ความต้องการ, price/ ราคาขาย, rawmat/ ราคา butadiene
│   ├── simulation.py                   # หน้า /simulator เดิม
│   ├── sample_data/                    # ข้อมูลสมมติ ไม่ใช่ข้อมูลลูกค้า
│   └── tests/
└── Frontend/src/
    ├── app/                            # หน้าเว็บ แต่ละหน้าแค่ประกอบ component
    ├── features/                       # แยกตามฟีเจอร์: api, การคำนวณ (pure function), component, เทสต์
    │   ├── plans/                      # แผนปัจจุบันและตัวเลขที่ทุกหน้าใช้ร่วมกัน
    │   ├── scenarios/                  # scenario เดียวที่ทุกหน้าใช้ร่วมกัน
    │   ├── cockpit/, decision-map/, optimize/, logistics/
    │   └── coverage/, forecast/, prices/, planning-data/, simulation/
    ├── components/                     # ชิ้นส่วนกลาง: ui/, charts/, three/, AppShell (เมนู)
    └── lib/                            # apiClient, วันที่, รูปแบบตัวเลข
```

**เมื่อจะเพิ่มโค้ด**
- ค่าของกฎโรงงานใส่ใน `plant_config.yaml` แล้วให้ `engine.py` และ `manual.py` อ่านจากที่เดียวกัน
- ตัวเลขที่แสดงหลายหน้า (ส่งทันกี่ order, ช้ากี่ตัน, margin) มาจาก `features/plans/figures.ts` อย่าคำนวณซ้ำในหน้า
- ฉาก 3 มิติแยกจาก React อยู่ใน `cockpit/factory/scene.ts` และ `logistics/globe/scene.ts`

---

## API Endpoints

รายละเอียดทุกฟิลด์อยู่ที่ `http://localhost:8080/docs`

### แผนผลิต (Optimizer)

| Endpoint | ทำอะไร |
| :--- | :--- |
| `POST /api/v1/optimize` | หาแผนที่ดีที่สุด |
| `POST /api/v1/optimize/evaluate` | ประเมินตารางที่กำหนดเองโดยไม่ใช้ solver ตอบรูปแบบเดียวกับ `optimize` พร้อมวันที่และกฎที่ผิด |
| `GET /api/v1/optimize/catalog` | product group, สินค้าในแต่ละ group และกฎโรงงานที่หน้าเว็บใช้ |
| `GET /api/v1/plans`, `POST /api/v1/plans` | รายการแผนที่บันทึก, บันทึกแผน |
| `GET /api/v1/plans/current`, `GET /api/v1/plans/{id}` | เปิดแผน ตัวเลขคำนวณใหม่จากข้อมูลล่าสุด |
| `POST /api/v1/plans/{id}/current`, `DELETE /api/v1/plans/{id}` | ตั้งเป็นแผนปัจจุบัน, ลบ (ลบแผนปัจจุบันไม่ได้) |

ฟิลด์หลักของ `optimize` และ `evaluate`:

- `use_planning_data: true` วางแผนรายสินค้าจากข้อมูลวางแผน หน้าเว็บใช้แบบนี้เสมอ ลำดับความสำคัญคือ
  1. order ทันวัน (ตัน × วันที่ช้า)
  2. สต็อกไม่ต่ำกว่าขั้นต่ำ
  3. forecast ที่ยังไม่มี order
  4. เปลี่ยน grade น้อย
  5. เผื่อสต็อกให้ช่วงหลังจบแผน
- `monthly_product_demand` ความต้องการรายสินค้ารายเดือน ถ้าไม่ส่งจะใช้ forecast ที่บันทึกไว้
- `changes` เงื่อนไข what-if ข้อมูลที่เก็บไว้ไม่ถูกแก้
- `start_from` (`optimize`) ตารางที่ให้ solver เริ่มจาก แผนใหม่จึงไม่แย่กว่าตารางนั้นเมื่อวัดด้วยลำดับความสำคัญข้างบน
- `campaigns`, `cleanings`, `pair_plan` (`evaluate`) ตารางที่จะประเมิน และ `arrange_reactors: true` ให้ระบบวางช่วงล้าง reactor เอง

ตัวอย่างที่ใช้ได้กับข้อมูลสมมติ:

```json
{
  "use_planning_data": true,
  "start_date": "2026-11-09",
  "horizon_days": 53,
  "changes": {
    "plant_stops": [{ "start": "2026-11-16", "days": 5, "pair": "RX1-2" }],
    "order_changes": [{ "order_no": "9100000034", "item_no": 10, "due_date": "2026-12-01" }],
    "new_orders": [{ "material_no": "990101", "tons": 100, "due_date": "2026-12-08" }],
    "demand": [{ "pct": 10, "group": "BR150" }],
    "qc_days": 7,
    "butadiene": { "stock_tons": 2500, "deliveries": [{ "date": "2026-11-23", "tons": 6000 }] }
  }
}
```

`tons: 0` ใน `order_changes` คือยกเลิก order ส่วน `butadiene.run_until_empty: true` (`evaluate`) คือโรงงานเดินเต็มกำลังจนวัตถุดิบหมดถัง เหมือนไม่มีใครรู้ล่วงหน้าว่าของจะมาช้า

### ข้อมูลวางแผน (Planning data)

| Endpoint | ทำอะไร |
| :--- | :--- |
| `GET /api/v1/products`, `POST /api/v1/products`, `GET` และ `PATCH /api/v1/products/{material_no}` | สินค้า ไม่มีการลบ เลิกขายใช้ `PATCH {"is_active": false}` |
| `GET /api/v1/stock`, `/qc-lots`, `/sales-orders`, `/forecasts` | อ่านข้อมูลที่อยู่ในระบบ |
| `GET /api/v1/order-coverage` | order ไหนมีสต็อกหรือ lot รองรับแล้ว อะไรยังต้องผลิต |
| `GET /api/v1/product-demand-grid`, `GET /api/v1/forecast-grid` | ความต้องการแยกเดือน รายสินค้าหรือราย group |
| `GET /api/v1/client-files`, `POST /api/v1/client-files/import` | ไฟล์ของลูกค้ามีอะไร แถวไหนไม่ได้ใช้และเพราะอะไร, import เข้าระบบ |
| `POST /api/v1/imports/stock`, `/qc-lots`, `/sales-orders`, `/forecasts` | import CSV (`Content-Type: text/csv`) รูปแบบตาม [Backend/sample_data](Backend/sample_data/README.md) |
| `POST /api/v1/imports/stock-workbook` | import รายงานสต็อก `.xlsx` |
| `POST /api/v1/imports/sales-orders/batch` | รับ order แบบ JSON จากระบบอื่น |
| `PATCH /api/v1/sales-orders/{order_no}/{item_no}` | แก้ตัน วันส่ง สถานะ หรือปลายทาง ยอดสั่งต้องไม่ต่ำกว่ายอดที่ส่งแล้ว |
| `PUT /api/v1/stock-adjustments/{material_no}` | ปรับสต็อกด้วยมือ |
| `PUT /api/v1/forecasts/{group_code}/{month}`, `DELETE /api/v1/forecasts/{group_code}/{month}/manual` | ตั้ง forecast ของผู้วางแผน, ลบเพื่อกลับไปใช้ค่าจากโมเดล |
| `POST /api/v1/forecasts/from-engine` | ใช้ forecast จากโมเดล (มีฐานข้อมูล: ทำเองหลังเทรนทุกครั้ง) |
| `POST /api/v1/forecasts/from-sale-forecast`, `DELETE /api/v1/forecasts/sale-forecast` | ใช้หรือล้าง Sale forecast ของลูกค้า |

- CSV บันทึกทั้งไฟล์หรือไม่บันทึกเลย ถ้าผิดแม้แถวเดียวตอบ 422 พร้อมบรรทัดและคอลัมน์ที่ผิด ใช้ `?dry_run=true` เพื่อตรวจก่อน
- stock แทนที่ทั้ง snapshot ของวันนั้น ส่วนไฟล์อื่นอัปเดตตาม key แถวที่ไม่อยู่ในไฟล์คงเดิม
- order แบบ batch จับคู่ด้วย `order_no` + `item_no` ถ้ามี `source_updated_at` จะอัปเดตเฉพาะเมื่อเวลาต้นทางใหม่กว่าในระบบ
- ยังไม่มี login ใครเข้าถึง backend ได้ก็แก้ข้อมูลได้

```bash
curl -X POST "http://localhost:8080/api/v1/imports/sales-orders?dry_run=true" -H "Content-Type: text/csv" --data-binary @Backend/sample_data/mock/sap_sales_orders.csv
```

### พยากรณ์และขนส่ง (Forecasts and shipping)

| Endpoint | ทำอะไร |
| :--- | :--- |
| `GET /api/v1/models`, `/history`, `/forecast`, `POST /api/v1/retrain` | ความต้องการราย grade: ความแม่นยำ ประวัติ ค่าพยากรณ์พร้อมช่วง, เทรนใหม่ |
| `GET /api/v1/raw-material-price/forecast`, `/history`, `/models` | ราคา butadiene (P10, P50, P90) |
| `GET /api/v1/price/forecast`, `/history`, `/models` | ราคาขายราย grade ตามราคา butadiene |
| `GET /api/v1/economics` | ราคาทั้งสองราย group และเดือน ใช้คิด margin ของแผน |
| `GET /api/v1/shipping/lanes` | ประเทศปลายทางของรหัส ship-to และเวลาขนส่งจากประวัติ |
| `POST /api/v1/prices/refresh` | อ่านไฟล์ราคาและเส้นทางใหม่ |

### อื่นๆ (Other)

`GET /api/health` สถานะของ backend, ฐานข้อมูล, แหล่งข้อมูล และพยากรณ์ ส่วน `POST /api/simulate`, `POST /api/scenarios/save` และ `GET /api/scenarios` ใช้กับหน้า `/simulator`

---

## เทสต์ (Tests)

```powershell
cd Frontend
npm run lint; npm run typecheck; npm test; npm run build
```
```powershell
cd Backend
pip install -r requirements-dev.txt
pytest                              # ใช้ข้อมูลสมมติเสมอ ไม่ต้องมีไฟล์ของลูกค้า
python -m optimization.selftest     # ตรวจคำตอบของ solver กับกฎทุกข้อ
```

---

## ค่าที่ยังเป็นสมมติฐาน (Open Assumptions)

ต้องยืนยันกับ UBE ก่อนใช้ตัดสินใจจริง

- **Butadiene ในถังและรอบเรือ:** ไฟล์ของลูกค้าไม่มีข้อมูลนี้ ระบบสร้างรอบส่งตัวอย่างให้พอดีกับแผน (`features/scenarios/supply.ts`)
- **อายุ reactor วันแรกของแผน:** ใช้ค่าตัวอย่าง แก้ได้ใน **Plan inputs** ของหน้า Production plan และมีผลต่อจำนวน order ที่ส่งทัน
- **Butadiene ต่อยาง 1 ตัน และเพดานวันเปลี่ยน grade บางคู่:** ดูค่าที่มี `assumed: true` และรายการ `assumptions` ใน `plant_config.yaml`
- **วันเรือถึงปลายทาง:** คำนวณจากเวลารอเรือและเวลาเดินเรือตามประวัติ เพราะวันส่งใน order คือวันโหลดของที่โรงงาน
