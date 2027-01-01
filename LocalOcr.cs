using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;

class LocalOcr {
  static void Main(string[] args) {
    int width=int.Parse(args[0]),height=int.Parse(args[1]);
    var engine=OcrEngine.TryCreateFromUserProfileLanguages();
    if(engine==null)throw new InvalidOperationException("Windows OCR unavailable");
    var input=new BinaryReader(Console.OpenStandardInput());
    var buffer=input.ReadBytes(checked(width*height*4));
    var writer=new Windows.Storage.Streams.DataWriter();
    writer.WriteBytes(buffer);
    using(var bitmap=SoftwareBitmap.CreateCopyFromBuffer(writer.DetachBuffer(),BitmapPixelFormat.Bgra8,width,height,BitmapAlphaMode.Ignore)){
      var job=engine.RecognizeAsync(bitmap);
      while(job.Status==Windows.Foundation.AsyncStatus.Started) System.Threading.Thread.Sleep(25);
      var result=job.GetResults();
      Console.OutputEncoding=new UTF8Encoding(false);
      foreach(var line in result.Lines){
        double last=-1;
        foreach(var word in line.Words){
          var box=word.BoundingRect;
          if(last>=0 && box.X-last>box.Height*0.42)Console.Write(" ");
          Console.Write(word.Text);
          last=box.X+box.Width;
        }
        Console.WriteLine();
      }
    }
  }
}
