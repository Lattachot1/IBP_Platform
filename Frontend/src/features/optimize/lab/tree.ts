/** The family tree of the production plan page: what each version tried, and what the test persons made of it. */

export type Severity = 1 | 2 | 3;

export interface LabTest {
  /** who sat in front of it */
  who: string;
  /** size of the screen */
  screen: string;
  /** tasks finished, answers that were right, tasks given */
  done: number;
  right: number;
  tasks: number;
  /** clicks, drags, keys and scrolls for all tasks */
  steps: number;
  /** marks from 1 to 7 */
  easy: number;
  beauty: number;
}

export interface LabPain {
  severity: Severity;
  text: string;
  /** what was done about it, and in which version */
  answer?: string;
  fixedIn?: string;
}

export interface LabVersion {
  id: string;
  name: string;
  /** the row it stands in: 1 for the roots */
  round: number;
  /** the column, from 0 (left) to 1 (right) */
  lane: number;
  parents: string[];
  status: 'grown' | 'cut' | 'final' | 'testing';
  /** one sentence: the idea */
  idea: string;
  /** what is different from its parents */
  changes: string[];
  /** why it went on, or why not */
  verdict: string;
  tests: LabTest[];
  pains: LabPain[];
  liked: string[];
}

const planner = { who: 'คนวางแผนผลิต 41 ปี ถนัด Excel', screen: '1440×900', tasks: 9 };
const newcomer = { who: 'คนวางแผนผลิต 26 ปี เพิ่งเริ่มงาน 3 สัปดาห์', screen: '1440×900', tasks: 9 };

export const VERSIONS: LabVersion[] = [
  {
    id: 'F1', name: 'Focus', round: 1, lane: 0, parents: [], status: 'grown',
    idea: 'ไทม์ไลน์เส้นเดียว กราฟของ product ที่เลือกอยู่ใต้วันเดียวกัน ปุ่มปรับอยู่ด้านข้าง',
    changes: ['ลากบล็อกเพื่อเลื่อนหรือยืด', 'กราฟสต็อกและ order ตรงวันกับบล็อก', 'กด − / + เพื่อเปลี่ยนจำนวนวัน แล้วเห็นผลทันที'],
    tests: [{ ...planner, done: 7, right: 7, steps: 30, easy: 5, beauty: 5 }],
    pains: [
      { severity: 3, text: 'ช่วงคลีนเป็นแถบบางมาก กดหรือลากไม่ได้ และไม่บอกเหตุผล', fixedIn: 'F2', answer: 'ช่วงคลีนเป็นบล็อกเต็มและลากได้ อันที่ขยับเองไม่ได้จะบอกเหตุผลและวิธีเลื่อน' },
      { severity: 3, text: 'ไม่รู้ว่า reactor แต่ละคู่ใช้มากี่วันแล้ว', fixedIn: 'F2', answer: 'มีเส้นวันใช้งานของ RX1-2 และ RX3-4 ไต่ขึ้นหาเพดาน 60 วัน' },
      { severity: 2, text: 'กด Undo แล้วแผงด้านข้างบอกว่าแผนนี้ไม่ผลิต product นั้น ทั้งที่ยังผลิตอยู่', fixedIn: 'F2', answer: 'เป็นบั๊ก แก้ในทุกแบบแล้ว' },
      { severity: 2, text: 'บอกว่าเปลี่ยน product แบบนี้ไม่ได้ แต่ไม่บอกว่าเปลี่ยนเป็นอะไรได้', fixedIn: 'F2', answer: 'บอกว่าหลัง product นี้ผลิตอะไรต่อได้บ้าง' },
      { severity: 2, text: 'ไม่เห็นว่าวันนี้อยู่ตรงไหน และบล็อกสั้นไม่มีชื่อ', fixedIn: 'F2', answer: 'มีเส้นวันนี้ และชื่อแนวตั้งบนบล็อกสั้น' },
      { severity: 2, text: 'ช่อง "ใช้เป็นแผนปัจจุบัน" ถูกติ๊กไว้ก่อน เกือบทับแผนของทีม', fixedIn: 'F2', answer: 'ไม่ติ๊กไว้ก่อนแล้ว' },
      { severity: 1, text: 'ปุ่ม product บอกจำนวน order แต่อยากรู้ว่าช้ากี่ตัน', fixedIn: 'F2', answer: 'ปุ่มบอกตันที่ช้าแทน' },
    ],
    liked: ['ปุ่ม − / + กับเส้นประของสต็อกเดิม เห็นก่อนและหลังทันที', 'บอกเป็นคำว่า order ไหนเปลี่ยนเพราะเรา', 'เตือนตั้งแต่ตอนลาก ยังไม่ทันปล่อย'],
    verdict: 'ไปต่อ เพราะเห็นบล็อก กราฟ และปุ่มปรับของ product เดียวในจอเดียว ต้องแก้เรื่องช่วงคลีนก่อน',
  },
  {
    id: 'C1', name: 'Calendar', round: 1, lane: 0.25, parents: [], status: 'grown',
    idea: 'ปฏิทินรายเดือน ลากทับวันแล้วเลือก product',
    changes: ['หนึ่งแถบสีต่อหนึ่งช่วงผลิต', 'แต่ละวันบอกว่าต้องโหลดกี่ตันและช้ากี่ตัน'],
    tests: [{ ...planner, done: 7, right: 7, steps: 38, easy: 5, beauty: 6 }],
    pains: [
      { severity: 3, text: 'ปฏิทินไม่แสดงช่วงคลีน', fixedIn: 'C2', answer: 'ช่วงคลีนเป็นแถบของตัวเองใต้แถบผลิต' },
      { severity: 3, text: 'เลื่อนช่วงคลีนไม่ได้', fixedIn: 'C2', answer: 'ลากได้ อันที่ขยับเองไม่ได้จะบอกเหตุผลและวิธีเลื่อน' },
      { severity: 2, text: 'ไม่รู้ว่าใช้ reactor มากี่วันก่อนคลีน', fixedIn: 'C2', answer: 'เขียนไว้บนแถบคลีน' },
      { severity: 2, text: 'วันที่เปลี่ยน product แถบบอกอย่าง ข้อความบอกอีกอย่าง', fixedIn: 'C2', answer: 'บอกว่าวันนั้นเปลี่ยนจากอะไรเป็นอะไร ได้อย่างละกี่ตัน' },
      { severity: 2, text: 'ไม่เห็นว่าวันนี้คือวันไหน', fixedIn: 'C2', answer: 'วันนี้มีป้ายสีน้ำเงิน สัปดาห์ที่ผ่านไปแล้วพับเก็บ' },
      { severity: 2, text: 'รายการ order ที่ช้าแสดงแค่บางส่วน และกดดูที่เหลือไม่ได้', fixedIn: 'C2', answer: 'กดดูทั้งหมดได้' },
      { severity: 1, text: 'ปุ่มมีตัวเลขติดลบสีแดงทั้งที่ยังไม่ได้ทำอะไร นึกว่าแผนพัง', fixedIn: 'C2', answer: 'เปลี่ยนเป็นคำว่ามากขึ้นหรือน้อยลงกี่ order' },
    ],
    liked: ['ตัวเลขสำคัญอยู่บนสุด อ่านได้ทันที', 'กฎโรงงานเขียนเป็นประโยค', 'หนึ่งสีต่อหนึ่ง product เหมือนตาราง Excel ที่ใช้อยู่', 'บันทึกแผนทดลองได้โดยไม่กระทบทีม'],
    verdict: 'ไปต่อ เพราะคนที่ไม่คุ้น Gantt อ่านได้เลย แต่ต้องมีช่วงคลีนบนปฏิทิน',
  },
  {
    id: 'T1', name: 'Gantt', round: 1, lane: 0.5, parents: [], status: 'grown',
    idea: 'หนึ่งแถวต่อหนึ่ง product บนไทม์ไลน์เดียว กดตรงไหนก็มีการ์ดเด้งขึ้นมา',
    changes: ['ลากบล็อกข้ามแถวเพื่อเปลี่ยน product', 'เส้นเชื่อมลำดับการเปลี่ยน product', 'แถววันใช้งานของ reactor แต่ละคู่'],
    tests: [{ ...planner, done: 9, right: 9, steps: 37, easy: 6, beauty: 6 }],
    pains: [
      { severity: 2, text: 'ยืด product หนึ่ง แล้วตัวถัดไปหดโดยไม่บอก แถมการ์ดบังบล็อกที่หด', fixedIn: 'T2', answer: 'ปุ่มบอกก่อนว่าใครเสียวัน ด้านบนสรุปว่าอะไรเปลี่ยนบ้าง และไม่มีการ์ดมาบังแผน' },
      { severity: 2, text: 'ลากช่วงคลีนที่ขยับไม่ได้ ไม่มีอะไรเกิดขึ้น แต่หัวหน้าเว็บขึ้นว่าแก้แล้วยังไม่บันทึก', fixedIn: 'T2', answer: 'บอกเหตุผลทันทีที่ลาก และไม่นับว่าเป็นการแก้' },
      { severity: 2, text: 'ช่อง "ใช้เป็นแผนปัจจุบัน" ถูกติ๊กไว้ก่อน', fixedIn: 'T2', answer: 'ไม่ติ๊กไว้ก่อนแล้ว' },
      { severity: 2, text: 'ต้องเปิดดูทีละ product ถึงจะรู้ว่าช้ากี่ตันและรอถึงวันไหน', fixedIn: 'T2', answer: 'ตันที่ช้าอยู่ใต้ชื่อทุกแถว กดตัวเลขรวมด้านบนก็มีตารางของทุก product' },
      { severity: 1, text: 'ไม่เห็นเส้นวันนี้', fixedIn: 'T2', answer: 'มีเส้นวันนี้ลากผ่านทุกแถวและทุกกราฟ' },
      { severity: 1, text: 'มีของในสต็อก แต่ order ยังรอ ไม่เข้าใจว่าทำไม', fixedIn: 'T2', answer: 'บอกว่าของในสต็อกเป็นคนละแบบกับที่ order รอ' },
    ],
    liked: ['คล้าย Excel มีหนึ่งแถวหนึ่งสีต่อหนึ่ง product', 'กฎเขียนเป็นประโยคพร้อมวันที่', 'เห็นผลก่อนลงมือ', 'การ์ดของช่วงคลีนอธิบายว่าทำไมขยับไม่ได้'],
    verdict: 'ไปต่อ เพราะตอบถูกครบและได้คะแนนใช้ง่ายสูง เอากราฟและแผงด้านข้างของ Focus มาแทนการ์ดที่บังแผน',
  },
  {
    id: 'P1', name: 'Plant', round: 1, lane: 0.75, parents: [], status: 'cut',
    idea: 'ภาพโรงงาน มี reactor ของที่รอ QC และถังสต็อก ดูทีละวัน',
    changes: ['เลื่อนวันแล้วภาพทั้งโรงงานเปลี่ยนตาม', 'หยุดวันที่ต้องการแล้วเลือกว่าจะผลิตอะไรแทน'],
    tests: [{ ...planner, tasks: 8, done: 8, right: 8, steps: 34, easy: 6, beauty: 6 }],
    pains: [
      { severity: 2, text: 'แถบลำดับการผลิตไม่มีช่วงคลีน และเลื่อนช่วงคลีนไม่ได้' },
      { severity: 2, text: 'ถังบอกยอดช้าของวันนี้ แต่กล่องบอกยอดของทั้งแผน ตัวเลขเลยไม่ตรงกัน', fixedIn: 'F2', answer: 'ทุกที่บอกยอดของทั้งแผนเหมือนกัน' },
      { severity: 1, text: 'บล็อกสั้นไม่มีชื่อและลากไม่ได้' },
      { severity: 1, text: 'แถบเตือนแสดงกฎข้อที่สำคัญน้อยกว่าก่อน และบังปุ่ม', fixedIn: 'F2', answer: 'ข้อที่ต้องแก้ก่อนอยู่บนสุด และไม่บังอะไร' },
    ],
    liked: ['เห็นภาพถังและของที่รอ QC', 'ดูได้ว่า reactor ใช้มากี่วัน ณ วันไหนก็ได้'],
    verdict: 'สวยและเข้าใจง่าย แต่ปรับแผนได้ช้า เก็บแนวคิด "ตอนนี้ผลิตอะไร ต่อไปคืออะไร คลีนเมื่อไหร่" ไปไว้ด้านบนของทุกแบบ',
  },
  {
    id: 'Q1', name: 'Queue', round: 1, lane: 1, parents: [], status: 'cut',
    idea: 'การ์ดเรียงจากบนลงล่างตามลำดับที่โรงงานผลิต',
    changes: ['ลากการ์ดเพื่อสลับลำดับ', 'กด + ระหว่างการ์ดเพื่อเพิ่ม product'],
    tests: [{ ...planner, done: 9, right: 9, steps: 45, easy: 5, beauty: 6 }],
    pains: [
      { severity: 2, text: 'ไม่บอกว่าแต่ละ product ช้ากี่ตัน และตัวเลขรวมกดดูไม่ได้', fixedIn: 'F2', answer: 'กดตัวเลขรวมแล้วมีตารางของทุก product' },
      { severity: 2, text: 'การ์ดข้างๆ สั้นลงเงียบๆ และไม่บอกชื่อ order ที่โดน', fixedIn: 'F2', answer: 'ด้านบนสรุปว่าช่วงผลิตไหนเปลี่ยนและ order ไหนโดน' },
      { severity: 2, text: 'ช่วงคลีนเป็นตัวหนังสือเล็กสีเทา และเลื่อนไม่ได้' },
      { severity: 1, text: 'กล่องเตือนแสดงกฎข้อเดียวและบังการ์ด' },
      { severity: 1, text: 'สองช่วงของ product เดียวกันถูกรวมโดยไม่บอก' },
      { severity: 1, text: 'ต้องใช้เมาส์ไล่หาเองว่าสต็อกต่ำสุดวันไหน', fixedIn: 'F2', answer: 'จุดต่ำสุดเขียนไว้ในกราฟ' },
    ],
    liked: ['กฎเขียนเป็นประโยค', 'เห็นก่อนกับหลังพร้อมกัน', 'กล้าลองเพราะย้อนกลับได้'],
    verdict: 'ตอบถูกครบ แต่ต้องเลื่อนและคลิกมากที่สุด เก็บการเทียบก่อนกับหลังและกฎที่เป็นประโยคไว้ใช้ต่อ',
  },
  {
    id: 'F2', name: 'Focus 2', round: 2, lane: 0, parents: ['F1'], status: 'grown',
    idea: 'Focus ที่มีแถววันใช้งานของ reactor และบอกเป็นคำว่าสิ่งที่แก้ไปมีผลอะไร',
    changes: ['ด้านบนบอกว่าตอนนี้ผลิตอะไร ต่อไปคืออะไร คลีนเมื่อไหร่ และ product ไหนช้าที่สุด', 'พอแก้แผน แถบเดียวกันจะสรุปว่าอะไรเปลี่ยน order ไหนโดน และผิดกฎข้อไหน', 'ช่วงคลีนลากได้ กดแล้วเห็นว่าใช้มากี่วัน', 'เลือกได้ว่าจะเอาวันจาก product ถัดไป หรือเลื่อนทุกอย่างที่ตามมา'],
    tests: [{ ...newcomer, done: 9, right: 9, steps: 32, easy: 5, beauty: 6 }],
    pains: [
      { severity: 3, text: 'บางตัวเลือกไม่มีสามเหลี่ยมเตือน แต่กดแล้วผิดกฎ' },
      { severity: 2, text: 'บอกว่าผิดกฎข้อไหน แต่ไม่บอกว่าต้องแก้ยังไง' },
      { severity: 2, text: 'กราฟเพิ่มการผลิตมีให้เลือกแค่บางวัน และไม่สรุปว่าวันไหนดี' },
      { severity: 2, text: 'ตัวเลขข้าง RX1-2 เปลี่ยนตามเมาส์ แต่ไม่บอกว่าเป็นของวันไหน' },
      { severity: 1, text: 'ข้อความกฎถูกตัดตรงตัวเลขพอดี' },
      { severity: 1, text: 'กดทิ้งสิ่งที่แก้แล้วหายทันที ไม่มีอะไรบอก' },
    ],
    liked: ['รายการ order ที่ช้าตอบลูกค้าได้เลย', 'แถบสรุปว่าอะไรเปลี่ยน และบอกว่ากฎยังครบ', 'ป้ายบอกว่าเป็นแผนปัจจุบันหรือยังไม่บันทึก'],
    verdict: 'ตอบถูกครบทุกข้อ ไปต่อโดยต้องให้ระบบเสนอวิธีแก้เมื่อแผนผิดกฎ',
  },
  {
    id: 'C2', name: 'Calendar 2', round: 2, lane: 0.25, parents: ['C1'], status: 'grown',
    idea: 'ปฏิทินที่ลากแถบได้เหมือนนัดหมาย และมีช่วงคลีนอยู่ใต้แถบผลิต',
    changes: ['ลากแถบเพื่อเลื่อน ดึงปลายเพื่อยืดหรือหด', 'ช่วงคลีนบอกว่าใช้มากี่วัน', 'กราฟสต็อกและ order อยู่ด้านข้าง เห็นตลอดเวลาที่ปรับ', 'ใช้แถบสรุปด้านบนเดียวกับ Focus 2'],
    tests: [{ ...newcomer, done: 9, right: 9, steps: 53, easy: 5, beauty: 6 }],
    pains: [
      { severity: 3, text: 'บางตัวเลือกไม่มีสามเหลี่ยมเตือน แต่กดแล้วผิดกฎ' },
      { severity: 3, text: 'ช่วงผลิตหนึ่งหายไปจากแผน แต่ต้องเปิดดูทั้งหมดถึงจะรู้' },
      { severity: 3, text: 'ปุ่มเลื่อนช่วงคลีนพาไปแผนที่ผิดกฎ ต้องลองแก้เองหลายรอบ' },
      { severity: 2, text: 'เพิ่มการผลิตแล้วไม่บอกว่าวันไหนดี ต้องลองทีละวัน' },
      { severity: 2, text: 'ไม่มีที่ไหนบอกว่า RX1-2 ใช้มากี่วันแล้ว ต้องนับเอง' },
      { severity: 2, text: 'อยากได้ 5 วัน แต่ทั้งสองทางผิดกฎ ต้องคิดเองว่าให้แก้ตัวก่อนหน้า' },
      { severity: 1, text: 'ข้อความกฎถูกตัด' },
    ],
    liked: ['แถบสรุปว่า order ไหนช้าลงหรือเร็วขึ้น', 'ย้อนกลับได้ เลยกล้าลอง', 'ชี้ที่สามเหลี่ยมแล้วบอกว่าผิดกฎข้อไหน วันไหน'],
    verdict: 'ตอบถูกครบ แต่ใช้มากกว่าแบบอื่น 20 คลิก เพราะ reactor กับวันที่ควรเพิ่มไม่อยู่บนปฏิทิน',
  },
  {
    id: 'T2', name: 'Gantt 2', round: 2, lane: 0.5, parents: ['T1', 'F1'], status: 'grown',
    idea: 'แถวของ Gantt รวมกับกราฟและแผงด้านข้างของ Focus',
    changes: ['ตันที่ช้าอยู่ใต้ชื่อทุก product', 'ไม่มีการ์ดเด้งมาบังแผน รายละเอียดอยู่ด้านข้างแทน', 'ใช้แถบสรุปด้านบนเดียวกับ Focus 2'],
    tests: [{ ...newcomer, done: 9, right: 9, steps: 33, easy: 5, beauty: 6 }],
    pains: [
      { severity: 3, text: 'ปุ่มเลื่อนช่วงคลีนพาไปแผนที่ผิดกฎ แก้ข้อหนึ่งแล้วผิดอีกข้อ' },
      { severity: 2, text: 'บางตัวเลือกไม่มีสามเหลี่ยมเตือน แต่กดแล้วผิดกฎ' },
      { severity: 2, text: 'เตือนว่า 5 วันไม่ได้เพราะติดวันหยุด ทั้งที่เริ่มช้าลงก็ได้' },
      { severity: 2, text: 'ตัวเลขข้าง RX1-2 เปลี่ยนตามเมาส์ แต่ไม่บอกว่าเป็นของวันไหน' },
      { severity: 2, text: 'กราฟเพิ่มการผลิตมีให้เลือกแค่ทุก 4 วัน' },
    ],
    liked: ['แต่ละ product อยู่แถวของตัวเอง หาวันได้เร็วที่สุด', 'ช่วงคลีนที่ขยับไม่ได้บอกเหตุผลและให้ทางเลือก', 'เห็นผลตั้งแต่ตอนลาก'],
    verdict: 'คะแนนเท่ากับ Focus 2 ทุกข้อ จึงรวมสองแบบเข้าด้วยกันแทนการทำแยก',
  },
];

export const versionOf = (id: string) => VERSIONS.find((v) => v.id === id);

const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

/** The marks of a version over all its test persons. */
export function marksOf(version: LabVersion) {
  const { tests } = version;
  if (!tests.length) return null;
  const tasks = tests.reduce((n, t) => n + t.tasks, 0);
  return {
    people: tests.length,
    right: tests.reduce((n, t) => n + t.right, 0) / tasks,
    easy: mean(tests.map((t) => t.easy)),
    beauty: mean(tests.map((t) => t.beauty)),
    steps: Math.round(tests.reduce((n, t) => n + t.steps, 0) / tasks * 10) / 10,
  };
}
