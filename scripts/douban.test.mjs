import assert from 'node:assert/strict';
import test from 'node:test';
import { merge, movieCredits, parseFeed, parsePage, publicationRows, user } from './douban.mjs';

const home = 'https://www.douban.com/people/' + user + '/';
const source = '<a href="' + home + '">主页</a>';
const date = '<span class="date">2026-12-04</span>';
const movie = source + '<h1>看过的影视(1)</h1><div class="item comment-item">' +
  '<a href="https://movie.douban.com/subject/123/"><em>片名 / A &amp; B</em></a>' +
  '<li class="intro">2001 / 中国大陆 / 导演 / 90分钟</li>' + date + '</div>';

test('拒绝非本人、想看及无法识别的页面', () => {
  assert.throws(() => parsePage('movie', movie.replace(home, '/people/' + user + '-other/')));
  assert.throws(() => parsePage('movie', movie.replace('看过', '想看')));
  assert.throws(() => parsePage('movie', '<h1>请先登录</h1>'));
  assert.throws(() => parsePage('movie', movie.replace(date, '')));
});

test('收藏 RSS 只补充已看影视，按北京时间归档，保留已有元数据', () => {
  const [film] = parsePage('movie', movie);
  assert.equal(film.rating, null);
  assert.equal(film.originalTitle, 'A & B');
  const item = '<item><title>看过片名</title><link>' + film.url + '</link>' +
    '<pubDate>Thu, 03 Dec 2026 17:00:00 GMT</pubDate><p>推荐: 力荐</p>' +
    '<p>备注: 甲&lt;乙<br>第二行</p></item>';
  const rss = '<link>' + home + '</link>' + item +
    item.replace('看过', '想看') + item.replace('movie.', 'music.');
  const updates = parseFeed(rss);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].date, '2026-12-04');
  assert.equal('comment' in updates[0], false);
  const archive = new Map([[film.id, film]]);
  merge(archive, updates);
  merge(archive, updates);
  assert.equal(archive.size, 1);
  assert.equal(archive.get(film.id).creator, '导演');
  assert.equal(archive.get(film.id).year, '2001');
  assert.equal(archive.get(film.id).rating, 5);
});

test('游戏评分来自个人星标', () => {
  const [game] = parsePage('game', source + '<h1>玩过的游戏</h1>' +
    '<a class="game-poster" href="https://www.douban.com/game/123/"></a>' +
    '<div class="game-title"><a href="#">白门 The White Door</a></div>' +
    '<strong>9.2</strong><span class="rating-star allstar30"></span>' + date);
  assert.equal(game.rating, 3);
  assert.equal(game.title, '白门');
  assert.equal(game.originalTitle, 'The White Door');
});

test('书和专辑保留作者、艺人及原始题名', () => {
  const [book] = parsePage('book', source + '<h1>读过的书</h1><li class="subject-item">' +
    '<h2><a href="https://book.douban.com/subject/123/" title="星际穿越"></a></h2>' +
    '<div class="pub">[美] 基普·索恩 / 译者 / 2015-6</div>' + date);
  const [album] = parsePage('music', source + '<h1>听过的音乐</h1><div class="item comment-item">' +
    '<a href="https://music.douban.com/subject/123/"><em>Help!</em></a>' +
    '<li class="intro">The Beatles / 1965 / 专辑</li>' + date);
  assert.equal(book.creator, '基普·索恩');
  assert.equal(album.creator, 'The Beatles');
  assert.equal(album.title, 'Help!');
  assert.notEqual(book.id, album.id);
});
test('不把个人短评写进站点数据', () => {
  const [film] = parsePage('movie', movie.replace(date, date + '<span class="comment">此处不公开</span>'));
  assert.equal('comment' in film, false);
  assert.ok(!JSON.stringify(film).includes('此处不公开'));
});

test('电影导演按原顺序保留，跳过国家、网站、日期和剧名', () => {
  assert.equal(movieCredits('奥德赛', '演员 / 美国 / 英国 / 克里斯托弗·诺兰 / 2026-07-15 / 173分钟'), '克里斯托弗·诺兰');
  assert.equal(movieCredits('黑镜 第一季', '英国 / www.example.org / 甲 / 乙 / 黑镜 / 45 分钟'), '甲、乙');
  assert.equal(movieCredits('纪录片', '2023-05-23(美国) / 美国 / 11分钟 / 编剧'), '');
  assert.equal(movieCredits('电影', '中国大陆 / 2026-01-01 12:30 / 101分钟'), '');
});

test('全量导入后保留其他类别，按日期降序去重，剔除历史短评', () => {
  const [film] = parsePage('movie', movie);
  const book = {id: 'book-123', kind: 'book', title: '书名', date: '2024-02-10'};
  const archive = new Map([[book.id, {...book, comment: '个人笔记'}]]);
  merge(archive, [film, {...film, comment: '短评'}]);
  assert.deepEqual(publicationRows(archive), [film, book]);
});
