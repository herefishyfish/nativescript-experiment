import * as TKUnit from '../tk-unit';
import * as fs from '@ns-experiment/core/file-system';

export function setUp() {
  fs.resetFileSystem();
}

export function tearDown() {
  fs.resetFileSystem();
}

export function testPathNormalize() {
  const documents = fs.knownFolders.documents();
  const normalizedPath = fs.path.normalize(`${documents.path}///test.txt`);
  TKUnit.assertEqual(normalizedPath, `${documents.path}/test.txt`);
}

export function testPathJoin() {
  const documents = fs.knownFolders.documents();
  const joined = fs.path.join(documents.path, 'myFiles', 'test.txt');
  TKUnit.assertEqual(joined, `${documents.path}/myFiles/test.txt`);
}

export function testPathSeparator() {
  TKUnit.assertEqual(fs.path.separator, '/');
}

export async function testFileFromPathReadWrite() {
  const documents = fs.knownFolders.documents();
  const filePath = fs.path.join(documents.path, 'FileFromPath.txt');
  const file = fs.File.fromPath(filePath);
  await file.writeText('Something');
  const content = await file.readText();
  TKUnit.assertEqual(content, 'Something', 'File read/write not working.');
  await file.remove();
  TKUnit.assertFalse(fs.File.exists(file.path));
}

export async function testFolderFromPathAndExists() {
  const folderPath = fs.path.join(fs.knownFolders.documents().path, 'music');
  const folder = fs.Folder.fromPath(folderPath);
  TKUnit.assert(folder, 'Folder.fromPath API not working.');
  TKUnit.assertTrue(fs.Folder.exists(folder.path));
  await folder.remove();
  TKUnit.assertFalse(fs.Folder.exists(folder.path));
}

export function testGetKnownFoldersAndParent() {
  const documents = fs.knownFolders.documents();
  const temp = fs.knownFolders.temp();
  TKUnit.assertTrue(documents.isKnown);
  TKUnit.assertTrue(temp.isKnown);

  const file = documents.getFile('Test_File.txt');
  TKUnit.assertEqual(file.extension, 'txt');
  TKUnit.assertEqual(file.isLocked, false);
  TKUnit.assertTrue(file.lastModified instanceof Date);
  TKUnit.assertEqual(file.size, 0);
  TKUnit.assertEqual(file.name, 'Test_File.txt');
  TKUnit.assertEqual(file.parent, documents);
}

export async function testGetEntitiesAndEnumEntities() {
  const documents = fs.knownFolders.documents();
  documents.getFile('Test.txt');
  documents.getFile('Test1.txt');
  const testFolder = documents.getFolder('testFolder');
  testFolder.getFile('Nested.txt');

  const entities = await documents.getEntities();
  const names = entities.map((e) => e.name);
  TKUnit.assertTrue(names.includes('Test.txt'));
  TKUnit.assertTrue(names.includes('Test1.txt'));
  TKUnit.assertTrue(names.includes('testFolder'));
  TKUnit.assertFalse(names.includes('Nested.txt'));

  const visited: string[] = [];
  documents.eachEntity((entity) => {
    visited.push(entity.name);
    return true;
  });
  TKUnit.assertTrue(visited.includes('Test.txt'));
  TKUnit.assertFalse(visited.includes('Nested.txt'));
}

export async function testFileRenameCopyAppendAndLineBreaks() {
  const documents = fs.knownFolders.documents();
  const file = documents.getFile('Test.txt');
  await file.rename('Test_renamed.txt');
  TKUnit.assertEqual(file.name, 'Test_renamed.txt');
  TKUnit.assertTrue(documents.contains('Test_renamed.txt'));

  await file.appendText('Hello');
  await file.appendText(' World');
  TKUnit.assertEqual(file.size, 11);
  TKUnit.assertEqual(await file.readText(), 'Hello World');

  const copyPath = fs.path.join(fs.knownFolders.temp().path, 'copied.txt');
  await file.copy(copyPath);
  const copyFile = fs.File.fromPath(copyPath);
  TKUnit.assertEqual(await copyFile.readText(), 'Hello World');

  const lineBreaks = '\nfirst\r\nsecond\rthird\n\n';
  copyFile.writeTextSync(lineBreaks);
  TKUnit.assertEqual(copyFile.readTextSync(), lineBreaks);
  TKUnit.assertEqual(await copyFile.readText(), lineBreaks);
}

export async function testFolderClearAndKnownFolderGuards() {
  const documents = fs.knownFolders.documents();
  const rootFolder = documents.getFolder('rootFolder');
  const emptySubfolder = rootFolder.getFolder('emptySubfolder');
  TKUnit.assertTrue(fs.Folder.exists(emptySubfolder.path));

  await rootFolder.clear();
  TKUnit.assertFalse(fs.Folder.exists(emptySubfolder.path));
  TKUnit.assertEqual((await rootFolder.getEntities()).length, 0);

  let removeFailed = false;
  try {
    await fs.knownFolders.temp().remove();
  } catch {
    removeFailed = true;
  }
  TKUnit.assertTrue(removeFailed, 'Removing known folder must fail');
}
