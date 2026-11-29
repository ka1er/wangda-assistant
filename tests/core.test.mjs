import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTitle, chooseNextSection, decideLearningAction } from '../src/core.js';

const running = { status: 'running', scope: 'all' };
const section = (id, changes = {}) => ({ id, courseId: 'course-1', type: 6, status: 'not-started', required: true, active: false, ...changes });
const course = (sections, extra = {}) => ({ kind: 'course', sections, activeSectionId: null, media: null, ...extra });

test('标题匹配统一全半角、大小写和标点但保留有意义词', () => {
  assert.equal(normalizeTitle(' “ＡＩ 智联：人机协作！” '), 'ai智联人机协作');
  assert.notEqual(normalizeTitle('安全生产必修课程'), normalizeTitle('安全生产课程'));
  assert.notEqual(normalizeTitle('非必修课程'), normalizeTitle('必修课程'));
  assert.equal(normalizeTitle(null), '');
});

test('选择首个未完成课节并保留未知状态，不能只看活动课节后方', () => {
  const sections = [section('done', { status: 'completed' }), section('unknown', { status: 'unknown' }), section('later')];
  assert.equal(chooseNextSection(sections, 'all').id, 'unknown');
  assert.equal(chooseNextSection([], 'all'), null);
});

test('全部范围不能用必修完成率替代，必修范围只选择必修', () => {
  const sections = [section('optional', { required: false }), section('required', { status: 'completed' })];
  assert.equal(chooseNextSection(sections, 'all').id, 'optional');
  assert.equal(chooseNextSection(sections, 'required'), null);
});

test('无任务、暂停和空闲状态均无操作', () => {
  for (const task of [null, {}, { status: 'paused' }, { status: 'idle' }]) {
    assert.equal(decideLearningAction(course([section('first')]), task).type, 'idle');
  }
});

test('没有课节先等待页面识别，不能宣告完成', () => {
  assert.equal(decideLearningAction(course([]), running).type, 'wait');
});

test('活动课节未完成时始终等待平台状态，包括视频已结束', () => {
  const sections = [section('active', { status: 'learning', active: true }), section('next')];
  assert.equal(decideLearningAction(course(sections, { activeSectionId: 'active', media: { ended: true, paused: true } }), running).type, 'wait');
  assert.equal(decideLearningAction(course(sections, { media: { ended: false, paused: true } }), running).type, 'wait');
});

test('活动课节完成后回到前面漏学的课节', () => {
  const sections = [section('missed'), section('active', { status: 'completed' }), section('later')];
  const result = decideLearningAction(course(sections, { activeSectionId: 'active' }), running);
  assert.equal(result.type, 'select-section');
  assert.equal(result.sectionId, 'missed');
});

test('未知活动状态保持等待，不得跳过', () => {
  const sections = [section('unknown', { status: 'unknown', active: true }), section('later')];
  assert.equal(decideLearningAction(course(sections), running).type, 'wait');
});

test('未知目标状态等待确认后再选课节', () => {
  assert.equal(decideLearningAction(course([section('unknown', { status: 'unknown' })]), running).type, 'wait');
});

test('考试、作业、URL、H5和未知类型要求人工处理', () => {
  for (const type of [9, 18, 21, 8, 3, 4, 999, null]) {
    const result = decideLearningAction(course([section('manual', { type })]), running);
    assert.equal(result.type, 'manual', `type ${type}`);
    assert.equal(result.sectionId, 'manual');
  }
});

test('当前未完成考试同样要求人工处理', () => {
  assert.equal(decideLearningAction(course([section('exam', { type: 9, status: 'learning', active: true })]), running).type, 'manual');
});

test('受支持的资源类型可被选择', () => {
  for (const type of [1, 2, 5, 6, 7, 20]) {
    assert.deepEqual(decideLearningAction(course([section('resource', { type })]), running), { type: 'select-section', sectionId: 'resource' });
  }
});

test('必修范围中的人工课节不能自动跳过', () => {
  const sections = [section('exam', { type: 9 }), section('required-video')];
  assert.equal(decideLearningAction(course(sections), { ...running, scope: 'required' }).type, 'manual');
});

test('当前选修课不阻挡必修任务选择目标', () => {
  const sections = [section('optional', { required: false, status: 'learning', active: true }), section('required-video')];
  assert.equal(decideLearningAction(course(sections), { ...running, scope: 'required' }).sectionId, 'required-video');
});

test('只有目标范围课节全部completed才能完成课程', () => {
  const sections = [section('required', { status: 'completed' }), section('optional', { required: false })];
  assert.equal(decideLearningAction(course(sections), running).type, 'select-section');
  assert.equal(decideLearningAction(course(sections), { ...running, scope: 'required' }).type, 'course-complete');
  assert.equal(decideLearningAction(course(sections.map(item => ({ ...item, status: 'completed' }))), running).type, 'course-complete');
});

test('课程以外页面不进行课节操作，登录页提示人工', () => {
  assert.equal(decideLearningAction({ kind: 'home', sections: [section('first')] }, running).type, 'wait');
  assert.equal(decideLearningAction({ kind: 'subject', sections: [section('first')] }, running).type, 'wait');
  assert.equal(decideLearningAction({ kind: 'login', sections: [section('first')] }, running).type, 'manual');
});

test('课节清单未就绪时即使已解析课节全完成或有下一节也保持等待', () => {
  const doneSections = [section('s1', { status: 'completed' })];
  const res1 = decideLearningAction(course(doneSections, { sectionListReady: false, sectionListReason: '存在空章节' }), running);
  assert.equal(res1.type, 'wait');
  assert.match(res1.reason, /空章节/u);

  const pendingSections = [section('s1', { status: 'completed', active: true }), section('s2', { status: 'not-started' })];
  const res2 = decideLearningAction(course(pendingSections, { activeSectionId: 's1', sectionListReady: false }), running);
  assert.equal(res2.type, 'wait');
});
